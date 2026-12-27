import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma";
import { betweenDays, type ListFilter } from "@/lib/list-params";
import { arrivals, isAtPort, isExpected, orderStatus, settleDeposit } from "@/lib/purchase-order";
import { businessDay, businessToday, reportToday } from "@/lib/report-dates";
import type { PortArrivalInput, PurchaseOrderInput } from "@/lib/validation/purchase-order";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { lockRow, nextNumber } from "@/server/services/locks";
import { POSTING_ACCOUNTS } from "@/server/services/posting-accounts";

type Tx = Prisma.TransactionClient;

const GOODS = {
  lines: { orderBy: { id: "asc" }, select: { productId: true, quantity: true, unitCost: true } },
  purchases: {
    select: { createdAt: true, lines: { select: { productId: true, quantity: true } } },
  },
} satisfies Prisma.PurchaseOrderInclude;

type WithGoods = Prisma.PurchaseOrderGetPayload<{ include: typeof GOODS }>;

/** Where an order stands: what came, what is still to come, where it is, and if it is late. */
function progress(order: WithGoods) {
  const goods = arrivals(order.lines, order.purchases);
  const status = orderStatus(goods, order.closedAt !== null);
  const late =
    isExpected(status) &&
    order.expectedDate !== null &&
    businessDay(order.expectedDate) < reportToday();
  const atPort = isExpected(status) && isAtPort(order.portNotedAt, order.purchases);
  const sum = (key: "ordered" | "arrived") =>
    // Goods sent on top of the order don't make up for a product that is missing.
    goods.reduce((s, g) => s + (key === "ordered" ? g.ordered : g.ordered - g.left), 0);
  return { goods, status, late, atPort, ordered: sum("ordered"), arrived: sum("arrived") };
}

const worth = (lines: { quantity: Prisma.Decimal; unitCost: Prisma.Decimal }[]) =>
  lines.reduce((s, l) => s + Number(l.quantity) * Number(l.unitCost), 0);

/**
 * Orders with goods still to come, the first one expected first. A search also finds
 * the ones that were closed before everything came.
 */
export async function listWaitingOrders(filter: ListFilter) {
  const { q } = filter;
  const text = { contains: q, mode: "insensitive" } as const;
  const orders = await prisma.purchaseOrder.findMany({
    where: {
      date: betweenDays(filter),
      closedAt: q ? undefined : null,
      OR: q
        ? [
            { number: text },
            { supplier: { name: text } },
            { notes: text },
            { lines: { some: { product: { OR: [{ sku: text }, { name: text }] } } } },
          ]
        : undefined,
    },
    orderBy: [{ expectedDate: { sort: "asc", nulls: "last" } }, { date: "asc" }],
    include: {
      ...GOODS,
      supplier: { select: { name: true } },
      deposits: { select: { amount: true } },
    },
  });
  return orders
    .map((o) => ({
      id: o.id,
      number: o.number,
      expectedDate: o.expectedDate,
      supplier: o.supplier.name,
      total: worth(o.lines),
      deposit: o.deposits.reduce((s, d) => s + Number(d.amount), 0),
      ...progress(o),
    }))
    .filter((o) => o.status !== "arrived");
}

export async function getPurchaseOrder(id: string) {
  const order = await prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: true,
      lines: { orderBy: { id: "asc" }, include: { product: { select: { sku: true, name: true } } } },
      purchases: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: {
          lines: { select: { productId: true, quantity: true } },
          paymentAccount: { select: { code: true } },
        },
      },
      deposits: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        include: { account: { select: { name: true } } },
      },
    },
  });
  if (!order) return null;
  const now = progress(order);
  const deposit = order.deposits.reduce((s, d) => s + Number(d.amount), 0);
  const bills = order.purchases
    .filter((p) => p.paymentAccount.code === POSTING_ACCOUNTS.payable.code)
    .map((p) => ({ amount: Number(p.totalAmount) }));
  return {
    ...order,
    ...now,
    total: worth(order.lines),
    deposit,
    /** The part of the deposit that no bill has used yet. */
    held: settleDeposit(deposit, bills, true).held,
  };
}

/** Orders with goods still to come, the first one expected first. */
export async function listExpectedOrders(where: Prisma.PurchaseOrderWhereInput = {}) {
  const orders = await prisma.purchaseOrder.findMany({
    where: { ...where, closedAt: null },
    orderBy: [{ expectedDate: { sort: "asc", nulls: "last" } }, { date: "asc" }],
    include: {
      ...GOODS,
      lines: {
        ...GOODS.lines,
        select: { ...GOODS.lines.select, product: { select: { sku: true, name: true } } },
      },
      supplier: { select: { name: true } },
    },
  });
  return orders
    .map((o) => {
      const now = progress(o);
      return {
        id: o.id,
        number: o.number,
        supplierId: o.supplierId,
        supplier: o.supplier.name,
        expectedDate: o.expectedDate,
        portDate: o.portDate,
        ...now,
        items: now.goods.map((g, i) => ({ ...g, ...o.lines[i].product })),
      };
    })
    .filter((o) => isExpected(o.status));
}

const toLines = (lines: PurchaseOrderInput["lines"]) =>
  lines.map(({ productId, quantity, unitCost }) => ({ productId, quantity, unitCost }));

const header = (input: PurchaseOrderInput) => ({
  supplierId: input.supplierId,
  date: input.date,
  expectedDate: input.expectedDate ?? null,
  notes: input.notes || null,
});

export async function createPurchaseOrder(input: PurchaseOrderInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const number = await nextNumber(tx, "PurchaseOrder", "PO-");
    return tx.purchaseOrder.create({
      data: {
        ...header(input),
        number,
        createdById: userId,
        lines: { create: toLines(input.lines) },
      },
    });
  });
}

async function lockOrder(tx: Tx, id: string) {
  await lockRow(tx, "PurchaseOrder", id);
  return tx.purchaseOrder.findUniqueOrThrow({
    where: { id },
    include: {
      ...GOODS,
      supplier: { select: { name: true } },
      _count: { select: { purchases: true, deposits: true } },
    },
  });
}

export async function updatePurchaseOrder(id: string, input: PurchaseOrderInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    const used = order._count.purchases + order._count.deposits > 0;
    if (used && input.supplierId !== order.supplierId) {
      throw new UserError(
        "This order already has a purchase or a deposit, so it stays with this supplier.",
        "Sudah ada barang yang datang atau uang muka untuk PO ini, jadi pemasoknya tidak bisa diganti."
      );
    }
    await tx.purchaseOrderLine.deleteMany({ where: { purchaseOrderId: id } });
    await tx.purchaseOrder.update({
      where: { id },
      data: { ...header(input), lines: { create: toLines(input.lines) } },
    });
    await logAudit(
      "UPDATE_PURCHASE_ORDER",
      {
        number: order.number,
        supplier: order.supplier.name,
        before: { date: order.date, expectedDate: order.expectedDate, lines: order.lines },
        after: { date: input.date, expectedDate: input.expectedDate, lines: toLines(input.lines) },
      },
      userId,
      tx
    );
  });
}

/** Claim an order that goods still have to come for. */
export async function lockExpectedOrder(tx: Tx, id: string) {
  const order = await lockOrder(tx, id);
  const now = progress(order);
  if (!isExpected(now.status)) {
    throw new UserError(
      "This order isn't waiting for anything anymore. Reload the page.",
      "PO ini sudah tidak menunggu barang. Muat ulang halaman."
    );
  }
  return { ...order, ...now };
}

/** The goods reached the port. Nothing is booked: they aren't in the warehouse yet. */
export async function arriveAtPort(id: string, input: PortArrivalInput, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockExpectedOrder(tx, id);
    const { portDate, expectedDate = null } = input;
    await tx.purchaseOrder.update({
      where: { id },
      data: { portDate, portNotedAt: new Date(), expectedDate },
    });
    await logAudit(
      "PURCHASE_ORDER_AT_PORT",
      { number: order.number, supplier: order.supplier.name, portDate, expectedDate },
      userId,
      tx
    );
  });
}

/** It was a mistake: the goods aren't in the port. */
export async function undoArriveAtPort(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockExpectedOrder(tx, id);
    await tx.purchaseOrder.update({ where: { id }, data: { portDate: null, portNotedAt: null } });
    await logAudit(
      "PURCHASE_ORDER_NOT_AT_PORT",
      { number: order.number, supplier: order.supplier.name },
      userId,
      tx
    );
  });
}

/** Nothing more will come. Its deposit then counts as an ordinary payment. */
export async function closePurchaseOrder(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockExpectedOrder(tx, id);
    await tx.purchaseOrder.update({ where: { id }, data: { closedAt: businessToday() } });
    await logAudit(
      "CLOSE_PURCHASE_ORDER",
      { number: order.number, supplier: order.supplier.name },
      userId,
      tx
    );
  });
}

export async function reopenPurchaseOrder(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (!order.closedAt) return;
    await tx.purchaseOrder.update({ where: { id }, data: { closedAt: null } });
    await logAudit(
      "REOPEN_PURCHASE_ORDER",
      { number: order.number, supplier: order.supplier.name },
      userId,
      tx
    );
  });
}

export async function deletePurchaseOrder(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, id);
    if (order._count.purchases + order._count.deposits > 0) {
      throw new UserError(
        "This order already has a purchase or a deposit, so it can't be deleted. Close it instead.",
        "Sudah ada barang yang datang atau uang muka untuk PO ini, jadi tidak bisa dihapus. Pilih “Sisanya tidak datang” saja."
      );
    }
    await tx.purchaseOrder.delete({ where: { id } });
    await logAudit(
      "DELETE_PURCHASE_ORDER",
      { number: order.number, supplier: order.supplier.name, lines: order.lines },
      userId,
      tx
    );
  });
}

/**
 * May this purchase or deposit be put on that order? Claims the order, so that it
 * can't be closed or changed in the meantime.
 */
export async function checkOrderFor(
  tx: Tx,
  id: string,
  document: { supplierId: string; paymentAccountId?: string }
) {
  const order = await lockOrder(tx, id);
  if (order.supplierId !== document.supplierId) {
    throw new UserError(
      `Order ${order.number} is with ${order.supplier.name}. Choose that supplier.`,
      `Pesanan ${order.number} adalah pesanan ke ${order.supplier.name}. Pilih pemasok itu.`
    );
  }
  if (document.paymentAccountId === undefined || order._count.deposits === 0) return;
  const account = await tx.account.findUniqueOrThrow({ where: { id: document.paymentAccountId } });
  if (account.code !== POSTING_ACCOUNTS.payable.code) {
    throw new UserError(
      `A deposit was paid for order ${order.number}. Choose ${POSTING_ACCOUNTS.payable.label} as the payment account, so that the deposit is taken off this bill. Pay the rest through Payments.`,
      `Pesanan ${order.number} sudah dibayar uang mukanya. Pilih akun ${POSTING_ACCOUNTS.payable.label} supaya uang muka itu dipotong dari tagihan ini. Sisanya dibayar lewat menu Pembayaran.`
    );
  }
}
