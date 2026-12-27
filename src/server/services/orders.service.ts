import { prisma } from "@/lib/prisma";
import { SaleStatus } from "@/generated/prisma";
import { dueDateFromTerms } from "@/lib/due";
import { businessToday } from "@/lib/report-dates";
import { sellableUnits, STOCK_SELECT } from "@/lib/stock";
import { UserError } from "@/server/errors";
import { isPosted } from "@/server/sale-status";
import { logAudit } from "@/server/services/audit.service";
import { invoiceNumber } from "@/server/services/invoice-number";
import { postIfWorth } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { postingAccounts } from "@/server/services/posting-accounts";
import {
  saleEntries,
  saleFigures,
  sumOf,
  unitCostOf,
  type SaleFigures,
} from "@/server/services/sales.service";
import { openStock, saveStock } from "@/server/services/stock.service";

export type DraftOrderInput = SaleFigures & {
  customerId: string;
  salesmanId?: string | null;
  /** The number of the customer's own order. */
  customerPo?: string | null;
  createdById: string;
};

// A salesman files an order: nothing reaches the books or leaves the shelf yet,
// but the stock is RESERVED so that another order can't claim it. Approval posts.
export async function createDraftOrder(input: DraftOrderInput) {
  if (input.lines.length === 0) {
    throw new UserError("Add at least one item", "Tambahkan minimal satu barang");
  }
  return prisma.$transaction(async (tx) => {
    const { lines, figures } = saleFigures(input);
    const stock = await openStock(
      tx,
      lines.map((l) => l.productId)
    );
    for (const l of lines) stock.reserve(l.productId, l.quantity);
    await saveStock(tx, stock);

    const account = await postingAccounts(tx);
    const sale = await tx.sale.create({
      data: {
        ...figures,
        date: businessToday(),
        customerId: input.customerId,
        salesmanId: input.salesmanId || null,
        customerPo: input.customerPo?.trim() || null,
        // Salesman orders are always on credit.
        paymentAccountId: account("receivable"),
        totalCOGS: 0, // set at approval
        status: SaleStatus.PENDING,
        createdById: input.createdById,
        lines: { create: lines.map((l) => ({ ...l, unitCost: 0, lineCOGS: 0 })) },
      },
      include: { customer: { select: { name: true } } },
    });
    await logAudit(
      "CREATE_ORDER",
      { saleId: sale.id, customer: sale.customer.name, totalAmount: sale.totalAmount },
      input.createdById,
      tx
    );
    return sale;
  });
}

function assertPending(status: SaleStatus) {
  if (status === SaleStatus.PENDING) return;
  throw new UserError(
    "This order was already approved or rejected. Reload the page.",
    "Order ini sudah disetujui atau ditolak. Muat ulang halaman."
  );
}

// Orders filed before invoices were numbered have what the salesman typed in
// `reference`. On an order that isn't approved yet it can only be that.
const poOf = (order: { customerPo: string | null; reference: string | null }) =>
  order.customerPo ?? order.reference;

/**
 * Approval is the accounting event: the reservation turns into goods taken at
 * average cost, and revenue and COGS are posted. The invoice gets its number and
 * carries today's date, the same as its entries, and the toko's terms count from
 * there.
 */
export async function approveOrder(saleId: string, approverId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: {
        lines: { orderBy: { id: "asc" } },
        customer: { select: { name: true, termDays: true } },
      },
    });
    assertPending(sale.status);

    const stock = await openStock(
      tx,
      sale.lines.map((l) => l.productId)
    );
    for (const l of sale.lines) stock.release(l.productId, l.quantity);
    const costs = sale.lines.map((l) =>
      stock.take(l.productId, l.quantity, { useReserved: true })
    );
    await saveStock(tx, stock);
    for (const [i, l] of sale.lines.entries()) {
      await tx.saleLine.update({
        where: { id: l.id },
        data: { lineCOGS: costs[i], unitCost: unitCostOf(costs[i], l.quantity) },
      });
    }

    const date = businessToday();
    const totalCOGS = sumOf(costs);
    const reference = await invoiceNumber(tx, { date });
    const entries = await saleEntries(tx, {
      date,
      reference,
      paymentAccountId: sale.paymentAccountId,
      userId: approverId,
      fromOrder: true,
      totalAmount: sale.totalAmount,
      discountAmount: sale.discountAmount,
      ppnAmount: sale.ppnAmount,
      totalCOGS,
    });
    const updated = await tx.sale.update({
      where: { id: saleId },
      data: {
        status: SaleStatus.APPROVED,
        date,
        dueDate: dueDateFromTerms(date, sale.customer.termDays),
        reference,
        customerPo: poOf(sale),
        totalCOGS,
        revenueJournalEntryId: await postIfWorth(entries.revenue, tx),
        cogsJournalEntryId: await postIfWorth(entries.cogs, tx),
        approvedById: approverId,
        approvedAt: new Date(),
      },
    });
    await logAudit(
      "APPROVE_ORDER",
      { saleId, reference, customer: sale.customer.name, totalAmount: sale.totalAmount, totalCOGS },
      approverId,
      tx
    );
    return updated;
  });
}

/** Turn an order down: the reserved stock is free again, nothing was posted. */
export async function rejectOrder(saleId: string, userId: string, reason?: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      include: { lines: true, customer: { select: { name: true } } },
    });
    assertPending(sale.status);

    const stock = await openStock(
      tx,
      sale.lines.map((l) => l.productId)
    );
    for (const l of sale.lines) stock.release(l.productId, l.quantity);
    await saveStock(tx, stock);
    const updated = await tx.sale.update({
      where: { id: saleId },
      data: { status: SaleStatus.REJECTED },
    });
    await logAudit(
      "REJECT_ORDER",
      { saleId, customer: sale.customer.name, reason: reason?.trim() || null },
      userId,
      tx
    );
    return updated;
  });
}

/** Why orders were turned down. The reason lives in the audit log. */
async function rejectReasons(saleIds: string[]) {
  const reasons = new Map<string, string>();
  if (saleIds.length === 0) return reasons;
  const logs = await prisma.auditLog.findMany({
    where: { action: "REJECT_ORDER", OR: saleIds.map((id) => ({ detail: { contains: id } })) },
    select: { detail: true },
  });
  for (const { detail } of logs) {
    try {
      const { saleId, reason } = JSON.parse(detail);
      if (typeof saleId === "string" && typeof reason === "string") reasons.set(saleId, reason);
    } catch {
      // Not ours to read.
    }
  }
  return reasons;
}

/** The approval queue, with what the decision depends on: prices and stock. */
export async function listPendingOrders() {
  const orders = await prisma.sale.findMany({
    where: { status: SaleStatus.PENDING },
    orderBy: { createdAt: "asc" },
    include: {
      customer: { select: { name: true, city: true } },
      salesman: { select: { name: true } },
      lines: {
        orderBy: { id: "asc" },
        include: {
          product: { select: { sku: true, name: true, unitPrice: true, ...STOCK_SELECT } },
        },
      },
    },
  });
  return orders.map((o) => ({
    id: o.id,
    createdAt: o.createdAt,
    customerPo: poOf(o),
    customerId: o.customerId,
    customer: o.customer,
    salesman: o.salesman?.name ?? null,
    net: Number(o.totalAmount),
    discount: Number(o.discountAmount),
    discountPct: o.discountRatePct === null ? null : Number(o.discountRatePct),
    ppn: Number(o.ppnAmount),
    lines: o.lines.map((l) => ({
      id: l.id,
      sku: l.product.sku,
      name: l.product.name,
      quantity: Number(l.quantity),
      unitPrice: Number(l.unitPrice),
      listPrice: Number(l.product.unitPrice),
      lineTotal: Number(l.lineTotal),
      /** Still free to sell after every waiting order, this one included. */
      stockLeft: sellableUnits(l.product),
    })),
  }));
}

// A salesman's own orders, the newest first.
export async function listMyOrders(userId: string, take = 100) {
  const orders = await prisma.sale.findMany({
    where: { createdById: userId },
    orderBy: { createdAt: "desc" },
    take,
    include: {
      customer: { select: { name: true } },
      lines: { orderBy: { id: "asc" }, include: { product: { select: { sku: true, name: true } } } },
    },
  });
  const reasons = await rejectReasons(
    orders.filter((o) => o.status === SaleStatus.REJECTED).map((o) => o.id)
  );
  return orders.map((o) => ({
    ...o,
    invoiceNo: isPosted(o.status) ? o.reference : null,
    customerPo: isPosted(o.status) ? o.customerPo : poOf(o),
    rejectReason: reasons.get(o.id) ?? null,
  }));
}
