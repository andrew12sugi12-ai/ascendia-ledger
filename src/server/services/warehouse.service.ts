import { prisma } from "@/lib/prisma";
import { DeliveryNoteStatus, SaleStatus, type Prisma } from "@/generated/prisma";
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
function countLines(lines: { id: string; quantity: Prisma.Decimal }[], counts: Count[]) {
  const byId = new Map(counts.map((c) => [c.lineId, c.receivedQty]));
  const counted = lines.map((l) => ({
    id: l.id,
    receivedQty: byId.get(l.id) ?? Number(l.quantity),
    ordered: Number(l.quantity),
  }));
  return { counted, discrepancy: counted.some((c) => c.receivedQty !== c.ordered) };
}

function assertNotReceived(receivedAt: Date | null) {
  if (!receivedAt) return;
  throw new UserError(
    "This was already checked in. Reload the page.",
    "Barang ini sudah dicatat diterima. Muat ulang halaman."
  );
}

// ── Receiving ──────────────────────────────────────────────────────────────
// The purchase's stock + accounting already posted when it was entered. These
// functions only record the physical goods-in confirmation by the warehouse.

export async function listReceiving() {
  return prisma.purchase.findMany({
    // What still has to be checked in comes first, then the latest arrivals.
    orderBy: [{ receivedAt: { sort: "desc", nulls: "first" } }, { date: "desc" }],
    take: 200,
    include: { supplier: { select: { name: true } }, lines: LINES_WITH_PRODUCT },
  });
}

// Goods-receipt. The warehouse counts what physically arrived against each
// ordered line. Any line whose counted qty differs from the ordered qty flags a
// discrepancy for admin review — it does NOT change stock or the ledger (those
// posted at ordered qty when the purchase was entered).
export async function markPurchaseReceived(
  purchaseId: string,
  userId: string,
  counts: Count[],
  note?: string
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
      tx
    );
  });
}

// ── Deliveries / Surat Jalan ────────────────────────────────────────────────
// A surat jalan is a logistics document only — no stock, no accounting. It is
// raised against an APPROVED sale and, once handed over, flips the sale to
// DELIVERED.

const NOT_CANCELLED = { status: { not: DeliveryNoteStatus.CANCELLED } };

export async function listPendingDeliveries() {
  return prisma.sale.findMany({
    where: { status: SaleStatus.APPROVED },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    include: {
      customer: { select: { name: true } },
      lines: LINES_WITH_PRODUCT,
      deliveryNotes: { where: NOT_CANCELLED },
    },
  });
}

/** The surat jalan that arrived, the latest first. */
export async function listSentDeliveries(take: number) {
  return prisma.deliveryNote.findMany({
    where: { status: DeliveryNoteStatus.DELIVERED },
    orderBy: [{ deliveredAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take,
    include: { sale: { include: { customer: { select: { name: true } } } } },
  });
}

export async function createDeliveryNote(
  saleId: string,
  userId: string,
  opts: { driver?: string; vehicle?: string; notes?: string }
) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: { customer: { select: { name: true } }, deliveryNotes: { where: NOT_CANCELLED } },
    });
    if (sale.deliveryNotes.length > 0) {
      const { number } = sale.deliveryNotes[0];
      throw new UserError(
        `Surat jalan ${number} already exists for this order. Reload the page.`,
        `Order ini sudah punya surat jalan ${number}. Muat ulang halaman.`
      );
    }
    if (sale.status !== SaleStatus.APPROVED) {
      throw new UserError(
        "Only an approved order can get a surat jalan.",
        "Hanya order yang sudah disetujui yang bisa dibuatkan surat jalan."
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
      },
    });
    await logAudit(
      "CREATE_SURAT_JALAN",
      { number, saleId, customer: sale.customer.name },
      userId,
      tx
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
    include: { sale: { include: { customer: { select: { name: true } } } } },
  });
}

export async function markDelivered(deliveryNoteId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const note = await lockDeliveryNote(tx, deliveryNoteId);
    if (note.status !== DeliveryNoteStatus.DRAFT) {
      throw new UserError(
        "This surat jalan was already delivered or cancelled. Reload the page.",
        "Surat jalan ini sudah terkirim atau dibatalkan. Muat ulang halaman."
      );
    }
    const now = new Date();
    await tx.deliveryNote.update({
      where: { id: deliveryNoteId },
      data: { status: DeliveryNoteStatus.DELIVERED, deliveredAt: now },
    });
    await tx.sale.update({
      where: { id: note.saleId },
      data: { status: SaleStatus.DELIVERED, deliveredAt: now },
    });
    await logAudit(
      "DELIVER_SURAT_JALAN",
      { number: note.number, saleId: note.saleId, customer: note.sale.customer.name },
      userId,
      tx
    );
  });
}

/**
 * Cancel a surat jalan that was made by mistake, or marked delivered by mistake.
 * The order goes back to "approved, still to be sent". No stock or money moves.
 */
export async function cancelDeliveryNote(deliveryNoteId: string, userId: string) {
  await prisma.$transaction(async (tx) => {
    const note = await lockDeliveryNote(tx, deliveryNoteId);
    if (note.status === DeliveryNoteStatus.CANCELLED) {
      throw new UserError(
        "This surat jalan was already cancelled.",
        "Surat jalan ini sudah dibatalkan."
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
      tx
    );
  });
}

export async function getDeliveryNoteForPrint(id: string) {
  return prisma.deliveryNote.findUnique({
    where: { id },
    include: { sale: { include: { customer: true, lines: LINES_WITH_PRODUCT } } },
  });
}

// ── Returns received (retur diterima) ───────────────────────────────────────
// Goods coming back from a toko. The return's stock + accounting already posted
// when it was recorded; this is the physical check-in with a discrepancy flag.

export async function listReturnsForWarehouse() {
  return prisma.salesReturn.findMany({
    orderBy: [{ receivedAt: { sort: "desc", nulls: "first" } }, { date: "desc" }],
    take: 200,
    include: { customer: { select: { name: true } }, lines: LINES_WITH_PRODUCT },
  });
}

export async function markReturnReceived(
  returnId: string,
  userId: string,
  counts: Count[],
  note?: string
) {
  await prisma.$transaction(async (tx) => {
    await lockRow(tx, "SalesReturn", returnId);
    const ret = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      include: { lines: true, customer: { select: { name: true } } },
    });
    assertNotReceived(ret.receivedAt);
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
      { returnId, number: ret.number, customer: ret.customer.name, discrepancy },
      userId,
      tx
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
