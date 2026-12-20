import { prisma } from "@/lib/prisma";
import { DeliveryNoteStatus, SaleStatus } from "@/generated/prisma";
import { logAudit } from "@/server/services/audit.service";

// ── Receiving ──────────────────────────────────────────────────────────────
// The purchase's stock + accounting already posted when it was entered. These
// functions only record the physical goods-in confirmation by the warehouse.

export async function listReceiving() {
  return prisma.purchase.findMany({
    orderBy: [{ receivedAt: "asc" }, { date: "desc" }],
    include: {
      supplier: { select: { name: true } },
      lines: {
        orderBy: { id: "asc" },
        include: { product: { select: { sku: true, name: true } } },
      },
    },
  });
}

// Goods-receipt. The warehouse counts what physically arrived against each
// ordered line. Any line whose counted qty differs from the ordered qty flags a
// discrepancy for admin review — it does NOT change stock or the ledger (those
// posted at ordered qty when the purchase was entered).
export async function markPurchaseReceived(
  purchaseId: string,
  userId: string,
  counts: { lineId: string; receivedQty: number }[],
  note?: string
) {
  const purchase = await prisma.purchase.findUnique({
    where: { id: purchaseId },
    include: { lines: true },
  });
  if (!purchase) throw new Error("Purchase not found");
  if (purchase.receivedAt) throw new Error("This purchase is already marked received.");

  const countById = new Map(counts.map((c) => [c.lineId, c.receivedQty]));
  let discrepancy = false;
  for (const line of purchase.lines) {
    const counted = countById.has(line.id)
      ? Number(countById.get(line.id))
      : Number(line.quantity);
    if (counted !== Number(line.quantity)) discrepancy = true;
  }

  await prisma.$transaction(async (tx) => {
    for (const line of purchase.lines) {
      const counted = countById.has(line.id)
        ? Number(countById.get(line.id))
        : Number(line.quantity);
      await tx.purchaseLine.update({
        where: { id: line.id },
        data: { receivedQty: counted },
      });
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
  });

  await logAudit(
    "RECEIVE_PURCHASE",
    { purchaseId, reference: purchase.reference, discrepancy },
    userId
  );
}

// ── Deliveries / Surat Jalan ────────────────────────────────────────────────
// A surat jalan is a logistics document only — no stock, no accounting. It is
// raised against an APPROVED sale and, once handed over, flips the sale to
// DELIVERED.

export async function listPendingDeliveries() {
  return prisma.sale.findMany({
    where: { status: SaleStatus.APPROVED },
    orderBy: { date: "asc" },
    include: {
      customer: { select: { name: true } },
      lines: {
        orderBy: { id: "asc" },
        include: { product: { select: { sku: true, name: true } } },
      },
      deliveryNotes: { where: { status: { not: DeliveryNoteStatus.CANCELLED } } },
    },
  });
}

export async function listDeliveryNotes() {
  return prisma.deliveryNote.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { sale: { include: { customer: { select: { name: true } } } } },
  });
}

async function nextSuratJalanNumber(): Promise<string> {
  const last = await prisma.deliveryNote.findFirst({
    orderBy: { number: "desc" },
    where: { number: { startsWith: "SJ-" } },
    select: { number: true },
  });
  const lastSeq = last ? parseInt(last.number.replace("SJ-", ""), 10) : 0;
  const next = (Number.isFinite(lastSeq) ? lastSeq : 0) + 1;
  return `SJ-${String(next).padStart(4, "0")}`;
}

export async function createDeliveryNote(
  saleId: string,
  userId: string,
  opts: { driver?: string; vehicle?: string; notes?: string }
) {
  const sale = await prisma.sale.findUnique({ where: { id: saleId } });
  if (!sale) throw new Error("Order not found");
  if (sale.status !== SaleStatus.APPROVED) {
    throw new Error("Only approved orders can get a surat jalan.");
  }

  const number = await nextSuratJalanNumber();
  const note = await prisma.deliveryNote.create({
    data: {
      number,
      saleId,
      date: new Date(),
      status: DeliveryNoteStatus.DRAFT,
      driver: opts.driver?.trim() || null,
      vehicle: opts.vehicle?.trim() || null,
      notes: opts.notes?.trim() || null,
      createdById: userId,
    },
  });
  await logAudit("CREATE_SURAT_JALAN", { number, saleId }, userId);
  return note;
}

export async function markDelivered(deliveryNoteId: string, userId: string) {
  const note = await prisma.deliveryNote.findUnique({ where: { id: deliveryNoteId } });
  if (!note) throw new Error("Surat jalan not found");
  if (note.status === DeliveryNoteStatus.DELIVERED) {
    throw new Error("This surat jalan is already delivered.");
  }

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    await tx.deliveryNote.update({
      where: { id: deliveryNoteId },
      data: { status: DeliveryNoteStatus.DELIVERED, deliveredAt: now },
    });
    await tx.sale.update({
      where: { id: note.saleId },
      data: { status: SaleStatus.DELIVERED, deliveredAt: now },
    });
  });
  await logAudit("DELIVER_SURAT_JALAN", { number: note.number, saleId: note.saleId }, userId);
}

export async function getDeliveryNoteForPrint(id: string) {
  return prisma.deliveryNote.findUnique({
    where: { id },
    include: {
      sale: {
        include: {
          customer: true,
          lines: { include: { product: { select: { sku: true, name: true } } } },
        },
      },
    },
  });
}

// ── Returns received (retur diterima) ───────────────────────────────────────
// Goods coming back from a toko. The return's stock + accounting already posted
// when it was recorded; this is the physical check-in with a discrepancy flag.

export async function listReturnsForWarehouse() {
  return prisma.salesReturn.findMany({
    orderBy: [{ receivedAt: "asc" }, { date: "desc" }],
    include: {
      customer: { select: { name: true } },
      lines: {
        orderBy: { id: "asc" },
        include: { product: { select: { sku: true, name: true } } },
      },
    },
  });
}

export async function markReturnReceived(
  returnId: string,
  userId: string,
  counts: { lineId: string; receivedQty: number }[],
  note?: string
) {
  const ret = await prisma.salesReturn.findUnique({
    where: { id: returnId },
    include: { lines: true },
  });
  if (!ret) throw new Error("Return not found");
  if (ret.receivedAt) throw new Error("This return is already marked received.");

  const countById = new Map(counts.map((c) => [c.lineId, c.receivedQty]));
  let discrepancy = false;
  for (const line of ret.lines) {
    const counted = countById.has(line.id)
      ? Number(countById.get(line.id))
      : Number(line.quantity);
    if (counted !== Number(line.quantity)) discrepancy = true;
  }

  await prisma.$transaction(async (tx) => {
    for (const line of ret.lines) {
      const counted = countById.has(line.id)
        ? Number(countById.get(line.id))
        : Number(line.quantity);
      await tx.salesReturnLine.update({
        where: { id: line.id },
        data: { receivedQty: counted },
      });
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
  });

  await logAudit("RECEIVE_RETURN", { returnId, number: ret.number, discrepancy }, userId);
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
    select: { id: true, sku: true, name: true, quantityOnHand: true, reservedQty: true },
  });
  return products.map((p) => {
    const onHand = Number(p.quantityOnHand);
    const reserved = Number(p.reservedQty);
    return { ...p, onHand, reserved, available: onHand - reserved };
  });
}

// ── Dashboard counts ────────────────────────────────────────────────────────

export async function warehouseCounts() {
  const [toReceive, toDeliver, returnsToReceive, assembledBikes, stockSkus] = await Promise.all([
    prisma.purchase.count({ where: { receivedAt: null } }),
    prisma.sale.count({ where: { status: SaleStatus.APPROVED } }),
    prisma.salesReturn.count({ where: { receivedAt: null } }),
    prisma.product.count({ where: { isActive: true, assembled: true } }),
    prisma.product.count({ where: { isActive: true, components: { none: {} } } }),
  ]);
  return { toReceive, toDeliver, returnsToReceive, assembledBikes, stockSkus };
}
