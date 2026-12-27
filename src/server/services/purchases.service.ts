import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { amountIn, betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { businessToday } from "@/lib/report-dates";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { loadSupplierAccounts, openDocuments, openIds } from "@/server/services/balances.service";
import {
  createJournalEntry,
  postStockDifference,
  rewriteJournalEntry,
} from "@/server/services/journal.service";
import { takeBackLandedCosts } from "@/server/services/landed-cost.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";
import { checkOrderFor, lockExpectedOrder } from "@/server/services/purchase-orders.service";
import {
  openStock,
  round2,
  saveStock,
  type StockBook,
} from "@/server/services/stock.service";

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export type RecordPurchaseInput = {
  date: Date;
  dueDate?: Date | null;
  supplierId: string;
  paymentAccountId: string;
  reference?: string | null;
  /** The order these goods came for. */
  purchaseOrderId?: string | null;
  createdById: string;
  lines: { productId: string; quantity: number; unitCost: number }[];
};

const toLines = (lines: RecordPurchaseInput["lines"]) =>
  lines.map((l) => {
    const quantity = new D(l.quantity);
    const unitCost = new D(l.unitCost);
    return {
      productId: l.productId,
      quantity,
      unitCost,
      lineTotal: round2(quantity.times(unitCost)),
    };
  });

const totalOf = (lines: { lineTotal: Decimal }[]) =>
  lines.reduce((sum, l) => sum.plus(l.lineTotal), ZERO);

const MEMO = "Purchase from supplier";

async function postPurchase(tx: Tx, input: RecordPurchaseInput) {
  const lines = toLines(input.lines);
  const totalAmount = totalOf(lines);
  const stock = await openStock(
    tx,
    lines.map((l) => l.productId)
  );
  for (const l of lines) stock.add(l.productId, l.quantity, l.lineTotal);
  await saveStock(tx, stock);

  const account = await postingAccounts(tx);
  const entry = await createJournalEntry(
    {
      date: input.date,
      reference: input.reference,
      memo: MEMO,
      sourceType: JournalSourceType.PURCHASE,
      createdById: input.createdById,
      lines: [
        { accountId: account("inventory"), debit: totalAmount.toNumber(), credit: 0 },
        { accountId: input.paymentAccountId, debit: 0, credit: totalAmount.toNumber() },
      ],
      mayBeEmpty: true,
    },
    tx
  );
  return tx.purchase.create({
    data: {
      date: input.date,
      dueDate: input.dueDate ?? null,
      supplierId: input.supplierId,
      paymentAccountId: input.paymentAccountId,
      reference: input.reference?.trim() || null,
      purchaseOrderId: input.purchaseOrderId || null,
      totalAmount,
      journalEntryId: entry.id,
      createdById: input.createdById,
      lines: { create: lines },
    },
  });
}

export async function recordPurchase(input: Omit<RecordPurchaseInput, "purchaseOrderId">) {
  return prisma.$transaction((tx) => postPurchase(tx, input));
}

type Counted = { productId: string; left: number; quantity: number };

/**
 * Goods of an order reached the warehouse. What was counted goes into stock, and
 * becomes a bill at the prices of the order, for the accountant to add the
 * supplier's invoice to. What didn't come is still expected.
 */
export async function receiveOrder(
  orderId: string,
  counted: Counted[],
  note: string | undefined,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const order = await lockExpectedOrder(tx, orderId);
    const seen = new Map(counted.map((c) => [c.productId, c]));
    if (order.goods.some((g) => g.left > 0 && seen.get(g.productId)?.left !== g.left)) {
      throw new UserError(
        "This order has changed in the meantime. Reload the page and count again.",
        "PO ini sudah berubah. Muat ulang halaman, lalu hitung lagi."
      );
    }
    const goods = order.lines.flatMap(({ productId, unitCost }) => {
      const { left = 0, quantity = 0 } = seen.get(productId) ?? {};
      return quantity > 0 ? [{ productId, quantity, unitCost: Number(unitCost), left }] : [];
    });
    if (goods.length === 0) {
      throw new UserError(
        "Fill in how many arrived.",
        "Isi dulu berapa barang yang tiba."
      );
    }
    const account = await postingAccounts(tx);
    const purchase = await postPurchase(tx, {
      date: businessToday(),
      supplierId: order.supplierId,
      paymentAccountId: account("payable"),
      purchaseOrderId: orderId,
      createdById: userId,
      lines: goods,
    });
    await tx.$executeRaw`UPDATE "PurchaseLine" SET "receivedQty" = "quantity" WHERE "purchaseId" = ${purchase.id}`;
    const discrepancy = goods.some((g) => g.quantity > g.left);
    await tx.purchase.update({
      where: { id: purchase.id },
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
        purchaseId: purchase.id,
        order: order.number,
        supplier: order.supplier.name,
        goods: goods.map(({ productId, quantity, left }) => ({ productId, quantity, expected: left })),
        discrepancy,
      },
      userId,
      tx
    );
    return purchase;
  });
}

const PURCHASE_FOR_CHANGE = {
  lines: { orderBy: { id: "asc" } },
  supplier: { select: { name: true } },
  journalEntry: { include: { lines: true } },
  landedCosts: { include: { journalEntry: { select: { date: true } } } },
} satisfies Prisma.PurchaseInclude;

async function lockPurchase(tx: Tx, purchaseId: string) {
  await lockRow(tx, "Purchase", purchaseId);
  return tx.purchase.findUniqueOrThrow({
    where: { id: purchaseId },
    include: PURCHASE_FOR_CHANGE,
  });
}

type Goods = Map<string, { quantity: Decimal; value: Decimal }>;

/** Quantity and value per product; a product may be on several lines. */
function goodsOf(lines: { productId: string; quantity: Decimal; lineTotal: Decimal }[]): Goods {
  const goods: Goods = new Map();
  for (const l of lines) {
    const now = goods.get(l.productId) ?? { quantity: ZERO, value: ZERO };
    goods.set(l.productId, {
      quantity: now.quantity.plus(l.quantity),
      value: now.value.plus(l.lineTotal),
    });
  }
  return goods;
}

/**
 * Bring the stock of one product in line with an edited purchase. Only the
 * difference moves. A corrected price belongs to the units of this purchase: the
 * ones still on the shelf get it as value, and for the ones already sold it is
 * HPP. Returns how much the value of the stock changed.
 */
export function correctPurchasedStock(
  stock: StockBook,
  productId: string,
  was: { quantity: Decimal; value: Decimal },
  now: { quantity: Decimal; value: Decimal }
): Decimal {
  const reprice = (units: Decimal, change: Decimal) => {
    if (change.isZero() || units.isZero()) return ZERO;
    const onHand = D.max(stock.row(productId).quantityOnHand, 0);
    const share = D.min(onHand.div(units), 1);
    return stock.revalue(productId, round2(change.times(share)));
  };

  if (now.quantity.lessThan(was.quantity)) {
    const fewer = was.quantity.minus(now.quantity);
    const itsValue = now.quantity.isZero()
      ? was.value
      : round2(was.value.times(fewer).div(was.quantity));
    const removed = stock.remove(productId, fewer, itsValue);
    const change = now.value.minus(was.value.minus(itsValue));
    return reprice(now.quantity, change).minus(removed);
  }
  const extra = now.quantity.minus(was.quantity);
  const extraValue = was.quantity.isZero()
    ? now.value
    : round2(now.value.times(extra).div(now.quantity));
  const repriced = reprice(was.quantity, now.value.minus(extraValue).minus(was.value));
  if (extra.greaterThan(0)) stock.add(productId, extra, extraValue);
  return repriced.plus(extra.greaterThan(0) ? extraValue : 0);
}

const lineKeys = (lines: { productId: string; quantity: Decimal; unitCost: Decimal }[]) =>
  lines
    .map((l) => `${l.productId}|${l.quantity.toString()}|${l.unitCost.toString()}`)
    .sort()
    .join();

/** Change a purchase. It stays the same record, with what the warehouse counted. */
export async function updatePurchase(
  purchaseId: string,
  input: Omit<RecordPurchaseInput, "createdById" | "purchaseOrderId">,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const purchase = await lockPurchase(tx, purchaseId);
    await assertPeriodOpen(
      [purchase.date, purchase.journalEntry.date, input.date],
      userId,
      tx
    );
    if (purchase.purchaseOrderId) await checkOrderFor(tx, purchase.purchaseOrderId, input);
    const lines = toLines(input.lines);
    const totalAmount = totalOf(lines);
    const account = await postingAccounts(tx);
    const inventoryId = account("inventory");
    // What this purchase put into Persediaan. An earlier price correction may
    // have moved part of it to HPP.
    let inventory = purchase.journalEntry.lines
      .filter((l) => l.accountId === inventoryId)
      .reduce((sum, l) => sum.plus(l.debit).minus(l.credit), ZERO);

    if (lineKeys(purchase.lines) !== lineKeys(lines)) {
      if (purchase.landedCosts.some((c) => c.toInventory.plus(c.toCOGS).greaterThan(0))) {
        throw new UserError(
          "Import costs were spread over the goods of this purchase. Remove the import costs first, then change the goods and record the costs again.",
          "Biaya impor sudah dibagi ke barang di pembelian ini. Hapus biaya impornya dulu, lalu ubah barangnya dan catat lagi biayanya."
        );
      }
      const was = goodsOf(purchase.lines);
      const now = goodsOf(lines);
      const products = [...new Set([...was.keys(), ...now.keys()])];
      const stock = await openStock(tx, products);
      const none = { quantity: ZERO, value: ZERO };
      for (const id of products) {
        inventory = inventory.plus(
          correctPurchasedStock(stock, id, was.get(id) ?? none, now.get(id) ?? none)
        );
      }
      await saveStock(tx, stock);

      // Keep what the warehouse counted for each product.
      const counted = [...purchase.lines];
      const newLines = lines.map((l) => {
        const i = counted.findIndex((old) => old.productId === l.productId);
        const old = i < 0 ? undefined : counted.splice(i, 1)[0];
        return { ...l, purchaseId, receivedQty: old?.receivedQty ?? null };
      });
      await tx.purchaseLine.deleteMany({ where: { purchaseId } });
      await tx.purchaseLine.createMany({ data: newLines });
      if (purchase.receivedAt) {
        await tx.purchase.update({
          where: { id: purchaseId },
          data: {
            receiptDiscrepancy: newLines.some((l) => !l.receivedQty?.equals(l.quantity)),
          },
        });
      }
    }

    const toCOGS = totalAmount.minus(inventory);
    const side = (accountId: string, amount: Decimal, description?: string) => ({
      accountId,
      debit: D.max(amount, 0).toNumber(),
      credit: D.max(amount.negated(), 0).toNumber(),
      description,
    });
    await rewriteJournalEntry(
      purchase.journalEntryId,
      {
        date: input.date,
        reference: input.reference,
        memo: MEMO,
        sourceType: JournalSourceType.PURCHASE,
        lines: [
          side(inventoryId, inventory),
          side(account("cogs"), toCOGS, "Koreksi HPP (unit sudah terjual)"),
          side(input.paymentAccountId, totalAmount.negated()),
        ],
        mayBeEmpty: true,
      },
      tx
    );
    await tx.purchase.update({
      where: { id: purchaseId },
      data: {
        date: input.date,
        dueDate: input.dueDate ?? null,
        supplierId: input.supplierId,
        paymentAccountId: input.paymentAccountId,
        reference: input.reference?.trim() || null,
        totalAmount,
      },
    });
    await logAudit(
      "UPDATE_PURCHASE",
      {
        purchaseId,
        supplier: purchase.supplier.name,
        reference: input.reference,
        before: { date: purchase.date, totalAmount: purchase.totalAmount },
        after: { date: input.date, totalAmount },
      },
      userId,
      tx
    );
    return { id: purchaseId };
  });
}

/** Remove a purchase, its import costs, and everything they did to the stock. */
export async function deletePurchase(purchaseId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const purchase = await lockPurchase(tx, purchaseId);
    await assertPeriodOpen(
      [
        purchase.date,
        purchase.journalEntry.date,
        ...purchase.landedCosts.map((c) => c.journalEntry.date),
      ],
      userId,
      tx
    );
    const account = await postingAccounts(tx);
    const inventoryId = account("inventory");
    const goods = goodsOf(purchase.lines);
    const stock = await openStock(tx, [...goods.keys()]);
    let leftStock = await takeBackLandedCosts(tx, stock, purchase, purchase.landedCosts);
    for (const [productId, g] of goods) {
      const others = await tx.purchaseLine.aggregate({
        where: { productId, purchaseId: { not: purchaseId } },
        _sum: { quantity: true, lineTotal: true },
      });
      const { quantity, lineTotal } = others._sum;
      const usual = quantity?.greaterThan(0) ? round2(lineTotal!.div(quantity)) : undefined;
      leftStock = leftStock.plus(stock.remove(productId, g.quantity, g.value, usual));
    }
    await saveStock(tx, stock);

    const booked = purchase.journalEntry.lines
      .filter((l) => l.accountId === inventoryId)
      .reduce((sum, l) => sum.plus(l.debit).minus(l.credit), ZERO)
      .plus(purchase.landedCosts.reduce((sum, c) => sum.plus(c.toInventory), ZERO));

    // Import costs go with the purchase; their entries are removed after them.
    await tx.purchase.delete({ where: { id: purchaseId } });
    await tx.journalEntry.deleteMany({
      where: {
        id: {
          in: [purchase.journalEntryId, ...purchase.landedCosts.map((c) => c.journalEntryId)],
        },
      },
    });
    await postStockDifference(
      {
        booked,
        leftStock,
        memo: `Hapus pembelian ${purchase.reference ?? purchase.supplier.name}: selisih nilai stok`,
        userId,
      },
      tx
    );
    await logAudit(
      "DELETE_PURCHASE",
      {
        purchaseId,
        date: purchase.date,
        supplier: purchase.supplier.name,
        reference: purchase.reference,
        totalAmount: purchase.totalAmount,
        importCosts: purchase.landedCosts.length,
        lines: purchase.lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitCost: l.unitCost,
        })),
      },
      userId,
      tx
    );
  });
}

/** One page of the purchase list, with what is still unpaid on each bill. */
/** Goods the warehouse received that still need the supplier's invoice number. */
export async function countWithoutInvoice() {
  return prisma.purchase.count({
    where: { purchaseOrderId: { not: null }, receivedAt: { not: null }, reference: null },
  });
}

export async function listPurchases(filter: ListFilter) {
  const { q, status, page } = filter;
  const onlyOpen = status === "unpaid" || status === "overdue";
  const all = onlyOpen ? openDocuments(await loadSupplierAccounts()) : null;
  const amount = amountIn(q);
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.PurchaseWhereInput = {
    date: betweenDays(filter),
    id: all ? { in: openIds(all, status === "overdue") } : undefined,
    OR: q
      ? [
          { supplier: { name: text } },
          { reference: text },
          { purchaseOrder: { number: text } },
          { id: { startsWith: q.toLowerCase() } },
          ...(amount ? [{ totalAmount: amount }] : []),
        ]
      : undefined,
  };
  const [rows, total, sum] = await Promise.all([
    prisma.purchase.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: {
        supplier: { select: { name: true } },
        purchaseOrder: { select: { number: true } },
      },
    }),
    prisma.purchase.count({ where }),
    prisma.purchase.aggregate({ where, _sum: { totalAmount: true } }),
  ]);
  const open =
    all ??
    openDocuments(await loadSupplierAccounts({ id: { in: rows.map((r) => r.supplierId) } }));
  return {
    total,
    amount: Number(sum._sum.totalAmount ?? 0),
    rows: rows.map((r) => ({
      id: r.id,
      date: r.date,
      dueDate: r.dueDate,
      reference: r.reference,
      orderNumber: r.purchaseOrder?.number ?? null,
      supplier: r.supplier.name,
      total: Number(r.totalAmount),
      open: open.get(r.id) ?? null,
    })),
  };
}

export async function getPurchase(id: string) {
  return prisma.purchase.findUnique({
    where: { id },
    include: {
      supplier: true,
      paymentAccount: true,
      journalEntry: { include: { lines: { include: { account: true } } } },
      lines: { orderBy: { id: "asc" }, include: { product: true } },
      landedCosts: { orderBy: { createdAt: "asc" } },
      purchaseOrder: { select: { id: true, number: true } },
    },
  });
}
