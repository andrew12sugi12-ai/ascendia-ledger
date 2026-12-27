import { prisma } from "@/lib/prisma";
import {
  DeliveryNoteStatus,
  SaleStatus,
  type Prisma,
} from "@/generated/prisma";
import { arrivalsByDay } from "@/lib/arrivals";
import { DAY_MS } from "@/lib/dashboard-math";
import { deliveryProgress, fullyDelivered } from "@/lib/delivery";
import { businessToday } from "@/lib/report-dates";
import { isCkd, sellableUnits, STOCK_SELECT } from "@/lib/stock";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { lockRow, nextNumber } from "@/server/services/locks";

type Tx = Prisma.TransactionClient;

const LINES_WITH_PRODUCT = {
  orderBy: { id: "asc" },
  include: { product: { select: { sku: true, name: true } } },
} as const;

type Count = { lineId: string; receivedQty: number };

/** What was counted per line. A line nobody touched was complete. */
function countLines(
  lines: { id: string; quantity: Prisma.Decimal }[],
  counts: Count[],
) {
  const byId = new Map(counts.map((c) => [c.lineId, c.receivedQty]));
  const counted = lines.map((l) => ({
    id: l.id,
    receivedQty: byId.get(l.id) ?? Number(l.quantity),
    ordered: Number(l.quantity),
  }));
  return {
    counted,
    discrepancy: counted.some((c) => c.receivedQty !== c.ordered),
  };
}

function assertNotReceived(receivedAt: Date | null) {
  if (!receivedAt) return;
  throw new UserError(
    "This was already checked in. Reload the page.",
    "Barang ini sudah dicatat diterima. Muat ulang halaman.",
  );
}

// ── Receiving ──────────────────────────────────────────────────────────────
// For goods the accountant entered as bought: their stock and accounting are posted
// already, so this only records that the warehouse counted them. Goods of an order
// are booked when they arrive (receiveOrder in purchases.service).

export async function listReceiving() {
  return prisma.purchase.findMany({
    // What still has to be checked in comes first, then the latest arrivals.
    orderBy: [
      { receivedAt: { sort: "desc", nulls: "first" } },
      { date: "desc" },
    ],
    take: 200,
    include: {
      supplier: { select: { name: true } },
      purchaseOrder: { select: { number: true } },
      lines: LINES_WITH_PRODUCT,
    },
  });
}

/** Bought and returned products the warehouse counted in during the last `days` days, today included. */
export async function listRecentArrivals(days: number) {
  // The day in Jakarta starts 7 hours before the same day in UTC.
  const start = new Date(
    businessToday().getTime() - (days - 1) * DAY_MS - 7 * 3_600_000,
  );
  const [purchases, returns] = await Promise.all([
    prisma.purchase.findMany({
      where: { receivedAt: { gte: start } },
      select: {
        receivedAt: true,
        supplier: { select: { name: true } },
        lines: {
          select: {
            productId: true,
            quantity: true,
            receivedQty: true,
            product: { select: { sku: true, name: true } },
          },
        },
      },
    }),
    prisma.salesReturn.findMany({
      where: { receivedAt: { gte: start } },
      select: {
        receivedAt: true,
        restock: true,
        customer: { select: { name: true } },
        lines: {
          select: {
            productId: true,
            quantity: true,
            receivedQty: true,
            damagedQty: true,
            product: { select: { sku: true, name: true } },
          },
        },
      },
    }),
  ]);
  const units = (l: {
    quantity: Prisma.Decimal;
    receivedQty: Prisma.Decimal | null;
  }) => Number(l.receivedQty ?? l.quantity);
  return arrivalsByDay([
    ...purchases.flatMap((p) =>
      p.lines.map((l) => ({
        kind: "purchase" as const,
        productId: l.productId,
        ...l.product,
        from: p.supplier.name,
        units: units(l),
        damaged: 0,
        receivedAt: p.receivedAt!,
      })),
    ),
    ...returns.flatMap((r) =>
      r.lines.map((l) => ({
        kind: "return" as const,
        productId: l.productId,
        ...l.product,
        from: r.customer.name,
        units: units(l),
        damaged: r.restock ? Number(l.damagedQty) : units(l),
        receivedAt: r.receivedAt!,
      })),
    ),
  ]);
}

// Goods-receipt. The warehouse counts what physically arrived against each
// ordered line. Any line whose counted qty differs from the ordered qty flags a
// discrepancy for admin review — it does NOT change stock or the ledger (those
// posted at ordered qty when the purchase was entered).
export async function markPurchaseReceived(
  purchaseId: string,
  userId: string,
  counts: Count[],
  note?: string,
) {
  await prisma.$transaction(async (tx) => {
    await lockRow(tx, "Purchase", purchaseId);
    const purchase = await tx.purchase.findUniqueOrThrow({
      where: { id: purchaseId },
      include: { lines: true, supplier: { select: { name: true } } },
    });
    assertNotReceived(purchase.receivedAt);
    const { counted, discrepancy } = countLines(purchase.lines, counts);
    for (const { id, receivedQty } of counted) {
      await tx.purchaseLine.update({ where: { id }, data: { receivedQty } });
    }
    await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        receivedAt: new Date(),
        receivedById: userId,
        receiptNote: note?.trim() || null,
        receiptDiscrepancy: discrepancy,
      },
    });
    await logAudit(
      "RECEIVE_PURCHASE",
      {
        purchaseId,
        supplier: purchase.supplier.name,
        reference: purchase.reference,
        discrepancy,
      },
      userId,
      tx,
    );
  });
}

// ── Deliveries / Surat Jalan ────────────────────────────────────────────────
// A surat jalan is a logistics document only — no stock, no accounting. It is
// raised against an APPROVED sale, for all of it or for the part that goes along
// on this trip. Once everything was handed over, the sale turns DELIVERED.

const NOT_CANCELLED = { status: { not: DeliveryNoteStatus.CANCELLED } };

/** Approved orders of which something still has to arrive, the oldest first. */
export async function listPendingDeliveries() {
  const sales = await prisma.sale.findMany({
    where: { status: SaleStatus.APPROVED },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    include: {
      customer: { select: { name: true } },
      lines: LINES_WITH_PRODUCT,
      deliveryNotes: {
        where: NOT_CANCELLED,
        orderBy: { createdAt: "asc" },
        include: { lines: LINES_WITH_PRODUCT },
      },
    },
  });
  return sales.map((sale) => {
    const products = new Map(sale.lines.map((l) => [l.productId, l.product]));
    return {
      id: sale.id,
      date: sale.date,
      reference: sale.reference,
      customer: sale.customer.name,
      notes: sale.deliveryNotes,
      goods: deliveryProgress(sale.lines, sale.deliveryNotes).map((g) => ({
        ...g,
        ...products.get(g.productId)!,
      })),
    };
  });
}

/** The surat jalan that arrived, the latest first. */
export async function listSentDeliveries(take: number) {
  return prisma.deliveryNote.findMany({
    where: { status: DeliveryNoteStatus.DELIVERED },
    orderBy: [
      { deliveredAt: { sort: "desc", nulls: "last" } },
      { createdAt: "desc" },
    ],
    take,
    include: {
      lines: LINES_WITH_PRODUCT,
      sale: {
        select: { reference: true, customer: { select: { name: true } } },
      },
    },
  });
}

type Goods = { productId: string; quantity: number }[];

export async function createDeliveryNote(
  saleId: string,
  userId: string,
  /** Without `lines` everything that is left goes along. */
  opts: { driver?: string; vehicle?: string; notes?: string; lines?: Goods },
) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: {
        customer: { select: { name: true } },
        lines: LINES_WITH_PRODUCT,
        deliveryNotes: { where: NOT_CANCELLED, include: { lines: true } },
      },
    });
    if (sale.status !== SaleStatus.APPROVED) {
      throw new UserError(
        "Only an approved order can get a surat jalan.",
        "Hanya order yang sudah disetujui yang bisa dibuatkan surat jalan.",
      );
    }
    const goods = deliveryProgress(sale.lines, sale.deliveryNotes);
    const wanted = new Map(
      (
        opts.lines ??
        goods.map((g) => ({ productId: g.productId, quantity: g.left }))
      ).map((l) => [l.productId, Number(l.quantity)]),
    );
    const lines = goods.flatMap(({ productId, left }) => {
      const quantity = wanted.get(productId) ?? 0;
      if (quantity > left) {
        const { name } = sale.lines.find(
          (l) => l.productId === productId,
        )!.product;
        throw new UserError(
          `${name}: only ${left} still has to be sent. Reload the page.`,
          `${name}: yang belum dikirim tinggal ${left}. Muat ulang halaman.`,
        );
      }
      return quantity > 0 ? [{ productId, quantity }] : [];
    });
    if (lines.length === 0) {
      throw new UserError(
        "Fill in how many go along on this trip.",
        "Isi jumlah barang yang dikirim kali ini.",
      );
    }
    const number = await nextNumber(tx, "DeliveryNote", "SJ-");
    const note = await tx.deliveryNote.create({
      data: {
        number,
        saleId,
        date: businessToday(),
        status: DeliveryNoteStatus.DRAFT,
        driver: opts.driver?.trim() || null,
        vehicle: opts.vehicle?.trim() || null,
        notes: opts.notes?.trim() || null,
        createdById: userId,
        lines: { create: lines },
      },
    });
    await logAudit(
      "CREATE_SURAT_JALAN",
      { number, saleId, customer: sale.customer.name },
      userId,
      tx,
    );
    return note;
  });
}

/** Lock the sale behind a surat jalan, then read the note as it is now. */
async function lockDeliveryNote(tx: Tx, id: string) {
  const { saleId } = await tx.deliveryNote.findUniqueOrThrow({
    where: { id },
    select: { saleId: true },
  });
  await lockRow(tx, "Sale", saleId);
  return tx.deliveryNote.findUniqueOrThrow({
    where: { id },
    include: {
      sale: {
        include: {
          customer: { select: { name: true } },
          lines: true,
          deliveryNotes: { where: NOT_CANCELLED, include: { lines: true } },
        },
      },
    },
  });
}

export async function markDelivered(deliveryNoteId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const note = await lockDeliveryNote(tx, deliveryNoteId);
    if (note.status !== DeliveryNoteStatus.DRAFT) {
      throw new UserError(
        "This surat jalan was already delivered or cancelled. Reload the page.",
        "Surat jalan ini sudah terkirim atau dibatalkan. Muat ulang halaman.",
      );
    }
    const now = new Date();
    await tx.deliveryNote.update({
      where: { id: deliveryNoteId },
      data: { status: DeliveryNoteStatus.DELIVERED, deliveredAt: now },
    });
    // The order is done with the last trip.
    const notes = note.sale.deliveryNotes.map((n) =>
      n.id === note.id ? { ...n, status: DeliveryNoteStatus.DELIVERED } : n,
    );
    if (fullyDelivered(deliveryProgress(note.sale.lines, notes))) {
      await tx.sale.update({
        where: { id: note.saleId },
        data: { status: SaleStatus.DELIVERED, deliveredAt: now },
      });
    }
    await logAudit(
      "DELIVER_SURAT_JALAN",
      {
        number: note.number,
        saleId: note.saleId,
        customer: note.sale.customer.name,
      },
      userId,
      tx,
    );
  });
}

/**
 * Cancel a surat jalan that was made by mistake, or marked delivered by mistake.
 * The order goes back to "approved, still to be sent". No stock or money moves.
 */
export async function cancelDeliveryNote(
  deliveryNoteId: string,
  userId: string,
) {
  await prisma.$transaction(async (tx) => {
    const note = await lockDeliveryNote(tx, deliveryNoteId);
    if (note.status === DeliveryNoteStatus.CANCELLED) {
      throw new UserError(
        "This surat jalan was already cancelled.",
        "Surat jalan ini sudah dibatalkan.",
      );
    }
    await tx.deliveryNote.update({
      where: { id: deliveryNoteId },
      data: { status: DeliveryNoteStatus.CANCELLED, deliveredAt: null },
    });
    if (note.sale.status === SaleStatus.DELIVERED) {
      await tx.sale.update({
        where: { id: note.saleId },
        data: { status: SaleStatus.APPROVED, deliveredAt: null },
      });
    }
    await logAudit(
      "CANCEL_SURAT_JALAN",
      {
        number: note.number,
        saleId: note.saleId,
        customer: note.sale.customer.name,
        wasDelivered: note.status === DeliveryNoteStatus.DELIVERED,
      },
      userId,
      tx,
    );
  });
}

/**
 * Part of an order was delivered and the rest is not going to be. The order leaves
 * the list of orders to send; the invoice stays as it is until a return is recorded.
 */
export async function closeDelivery(saleId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: {
        customer: { select: { name: true } },
        lines: true,
        deliveryNotes: { where: NOT_CANCELLED, include: { lines: true } },
      },
    });
    const goods = deliveryProgress(sale.lines, sale.deliveryNotes);
    if (
      sale.status !== SaleStatus.APPROVED ||
      goods.some((g) => g.onTheWay > 0) ||
      !goods.some((g) => g.delivered > 0)
    ) {
      throw new UserError(
        "This is only possible when part of the order arrived and nothing is on its way. Reload the page.",
        "Ini hanya bisa kalau sebagian order sudah terkirim dan tidak ada yang sedang di jalan. Muat ulang halaman.",
      );
    }
    await tx.sale.update({
      where: { id: saleId },
      data: { status: SaleStatus.DELIVERED, deliveredAt: new Date() },
    });
    await logAudit(
      "CLOSE_DELIVERY",
      {
        saleId,
        customer: sale.customer.name,
        reference: sale.reference,
        notSent: goods.reduce((sum, g) => sum + g.left, 0),
      },
      userId,
      tx,
    );
  });
}

export async function getDeliveryNoteForPrint(id: string) {
  return prisma.deliveryNote.findUnique({
    where: { id },
    include: {
      lines: LINES_WITH_PRODUCT,
      sale: { include: { customer: true } },
    },
  });
}

// ── Returns received (retur diterima) ───────────────────────────────────────
// Goods coming back from a toko are booked when they arrive (receiveSalesReturn in
// sales-return.service). Older returns were booked first; markReturnReceived only
// records that the warehouse counted those.

export async function listReturnsForWarehouse() {
  return prisma.salesReturn.findMany({
    orderBy: [
      { receivedAt: { sort: "desc", nulls: "first" } },
      { date: "desc" },
    ],
    take: 200,
    include: {
      customer: { select: { name: true } },
      lines: LINES_WITH_PRODUCT,
    },
  });
}

export async function markReturnReceived(
  returnId: string,
  userId: string,
  counts: Count[],
  note?: string,
) {
  await prisma.$transaction(async (tx) => {
    await lockRow(tx, "SalesReturn", returnId);
    const ret = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      include: { lines: true, customer: { select: { name: true } } },
    });
    assertNotReceived(ret.receivedAt);
    if (!ret.revenueJournalEntryId) {
      throw new UserError(
        "Reload the page and try again.",
        "Muat ulang halaman lalu coba lagi.",
      );
    }
    const { counted, discrepancy } = countLines(ret.lines, counts);
    for (const { id, receivedQty } of counted) {
      await tx.salesReturnLine.update({ where: { id }, data: { receivedQty } });
    }
    await tx.salesReturn.update({
      where: { id: returnId },
      data: {
        receivedAt: new Date(),
        receivedById: userId,
        receiptNote: note?.trim() || null,
        receiptDiscrepancy: discrepancy,
      },
    });
    await logAudit(
      "RECEIVE_RETURN",
      {
        returnId,
        number: ret.number,
        customer: ret.customer.name,
        discrepancy,
      },
      userId,
      tx,
    );
  });
}

// ── Stock view (quantities only — never cost/value) ─────────────────────────

export async function listStock(search?: string) {
  const q = search?.trim();
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      ...(q
        ? {
            OR: [
              { sku: { contains: q, mode: "insensitive" } },
              { name: { contains: q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { sku: "asc" }],
    select: { id: true, sku: true, name: true, ...STOCK_SELECT },
  });
  return products.map((p) => ({
    id: p.id,
    sku: p.sku,
    name: p.name,
    /** Null for a CKD bike: only its parts are on the shelf. */
    onHand: isCkd(p) ? null : Number(p.quantityOnHand),
    reserved: Number(p.reservedQty),
    available: sellableUnits(p),
  }));
}
