import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { businessDay, businessToday } from "@/lib/report-dates";
import { returnAmounts } from "@/lib/sale-return";
import { UserError } from "@/server/errors";
import { isPosted, RETURN_POSTED } from "@/server/sale-status";
import { logAudit } from "@/server/services/audit.service";
import {
  createJournalEntry,
  postIfWorth,
  postStockDifference,
} from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { POSTING_ACCOUNTS, postingAccounts } from "@/server/services/posting-accounts";
import { sumOf, unitCostOf } from "@/server/services/sales.service";
import { openStock, round2, saveStock } from "@/server/services/stock.service";

type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export type SalesReturnInput = {
  saleId: string;
  reason?: string | null;
  number?: string | null;
  lines: { saleLineId: string; quantity: number }[];
  createdById: string;
};

type Tx = Prisma.TransactionClient;

const isBooked = (ret: { revenueJournalEntryId: string | null }) =>
  ret.revenueJournalEntryId !== null;

/** The part of a returned line that went back on the shelf, and what that cost. */
function backInStock(line: { quantity: Decimal; damagedQty: Decimal; lineCOGS: Decimal }) {
  if (line.damagedQty.isZero()) return { quantity: line.quantity, cost: line.lineCOGS };
  const quantity = line.quantity.minus(line.damagedQty);
  return { quantity, cost: round2(line.lineCOGS.times(quantity).div(line.quantity)) };
}

/** What a sale charged, and what its returns already gave back. */
export function returnBasis(sale: {
  totalAmount: Decimal;
  discountAmount: Decimal;
  ppnAmount: Decimal;
  salesReturns: {
    revenueJournalEntryId: string | null;
    totalAmount: Decimal;
    ppnAmount: Decimal;
    lines: { lineTotal: Decimal }[];
  }[];
}) {
  const booked = sale.salesReturns.filter(isBooked);
  const total = (amounts: Decimal[]) => sumOf(amounts).toNumber();
  return {
    sale: {
      gross: total([sale.totalAmount, sale.discountAmount]),
      net: sale.totalAmount.toNumber(),
      ppn: sale.ppnAmount.toNumber(),
    },
    prior: {
      gross: total(booked.flatMap((r) => r.lines.map((l) => l.lineTotal))),
      net: total(booked.map((r) => r.totalAmount)),
      ppn: total(booked.map((r) => r.ppnAmount)),
    },
  };
}

/** A sale with what the return form needs: its goods and what already came back. */
export async function getSaleForReturn(id: string) {
  return prisma.sale.findUnique({
    where: { id },
    include: {
      customer: { select: { name: true } },
      paymentAccount: { select: { code: true, name: true } },
      lines: { orderBy: { id: "asc" }, include: { product: { select: { sku: true, name: true } } } },
      salesReturns: { include: { lines: true } },
    },
  });
}

const lockSaleForReturn = async (tx: Tx, saleId: string) => {
  await lockRow(tx, "Sale", saleId);
  return tx.sale.findUniqueOrThrow({
    where: { id: saleId },
    include: { lines: true, paymentAccount: true, salesReturns: { include: { lines: true } } },
  });
};

type ReturnedLine = { productId: string; unitPrice: Decimal; quantity: Decimal };

/** The goods of one sale at one price: a product can be on it at two prices. */
const priceKey = (l: { productId: string; unitPrice: Decimal }) =>
  `${l.productId}|${l.unitPrice.toFixed(2)}`;

/** Refuse more than was sold, counting the other returns, waiting ones too. */
function assertWasSold(sold: ReturnedLine[], returned: ReturnedLine[], wanted: ReturnedLine[]) {
  for (const keyOf of [priceKey, (l: ReturnedLine) => l.productId]) {
    const left = new Map<string, Decimal>();
    const change = (l: ReturnedLine, by: Decimal) =>
      left.set(keyOf(l), (left.get(keyOf(l)) ?? ZERO).plus(by));
    for (const l of sold) change(l, l.quantity);
    for (const l of returned) change(l, l.quantity.negated());
    for (const l of wanted) {
      change(l, l.quantity.negated());
      if (l.quantity.greaterThan(0) && left.get(keyOf(l))!.isNegative()) {
        throw new UserError(
          "More is being returned than was sold.",
          "Jumlah retur melebihi jumlah yang terjual."
        );
      }
    }
  }
}

/**
 * A toko wants to send goods back. This only tells the warehouse to expect them:
 * the stock and what the toko owes change when they are counted (receiveSalesReturn).
 */
export async function recordSalesReturn(input: SalesReturnInput) {
  return prisma.$transaction(async (tx) => {
    const sale = await lockSaleForReturn(tx, input.saleId);
    // Goods can only come back from a sale that actually left.
    if (!isPosted(sale.status)) {
      throw new UserError(
        "Only an approved sale can be returned.",
        "Hanya penjualan yang sudah disetujui yang bisa diretur."
      );
    }
    const date = businessToday();
    if (businessDay(date) < businessDay(sale.date)) {
      throw new UserError(
        "The return can't be dated before the sale.",
        "Tanggal retur tidak boleh sebelum tanggal penjualan."
      );
    }
    const lines = input.lines
      .filter((l) => l.quantity > 0)
      .map(({ saleLineId, quantity }) => {
        const line = sale.lines.find((l) => l.id === saleLineId);
        if (!line) {
          throw new UserError(
            "This sale was changed in the meantime. Reload the page and try again.",
            "Penjualan ini baru saja diubah. Muat ulang halaman lalu coba lagi."
          );
        }
        const { productId, unitPrice } = line;
        return { productId, unitPrice, quantity: new D(quantity) };
      });
    if (lines.length === 0) {
      throw new UserError("Nothing selected to return", "Belum ada barang yang diretur");
    }
    assertWasSold(sale.lines, sale.salesReturns.flatMap((r) => r.lines), lines);

    return tx.salesReturn.create({
      data: {
        number: input.number?.trim() || null,
        date,
        saleId: sale.id,
        customerId: sale.customerId,
        reason: input.reason?.trim() || null,
        totalAmount: 0,
        totalCOGS: 0,
        restock: false,
        createdById: input.createdById,
        lines: {
          create: lines.map((l) => ({
            ...l,
            announcedQty: l.quantity,
            lineTotal: round2(l.quantity.times(l.unitPrice)),
            unitCost: 0,
            lineCOGS: 0,
          })),
        },
      },
    });
  });
}

type CountedBack = { lineId: string; good: number; damaged: number };

/**
 * The returned goods are in the warehouse. What was counted is taken off what the
 * toko owes, or paid back; only the good part goes back into stock.
 */
export async function receiveSalesReturn(
  returnId: string,
  counted: CountedBack[],
  note: string | undefined,
  userId: string,
  date = businessToday()
) {
  return prisma.$transaction(async (tx) => {
    const { saleId } = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      select: { saleId: true },
    });
    const sale = await lockSaleForReturn(tx, saleId);
    const ret = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      include: { lines: { orderBy: { id: "asc" } }, customer: { select: { name: true } } },
    });
    if (isBooked(ret)) {
      throw new UserError(
        "This was already checked in. Reload the page.",
        "Barang ini sudah dicatat diterima. Muat ulang halaman."
      );
    }
    await assertPeriodOpen(date, userId, tx);

    const lines = ret.lines.map((l) => {
      const count = counted.find((c) => c.lineId === l.id) ?? { good: 0, damaged: 0 };
      const damagedQty = new D(count.damaged);
      return { ...l, quantity: damagedQty.plus(count.good), damagedQty };
    });
    if (lines.every((l) => l.quantity.isZero())) {
      throw new UserError("Fill in how many arrived.", "Isi dulu berapa barang yang tiba.");
    }
    const others = sale.salesReturns.filter((r) => r.id !== returnId);
    assertWasSold(sale.lines, others.flatMap((r) => r.lines), lines);

    // The goods come back at the cost they left with.
    const costs = (all: { productId: string; quantity: Decimal; lineCOGS: Decimal }[]) => {
      const totals = new Map<string, { quantity: Decimal; cost: Decimal }>();
      for (const l of all) {
        const now = totals.get(l.productId) ?? { quantity: ZERO, cost: ZERO };
        totals.set(l.productId, {
          quantity: now.quantity.plus(l.quantity),
          cost: now.cost.plus(l.lineCOGS),
        });
      }
      return totals;
    };
    const sold = costs(sale.lines);
    const back = costs(others.filter(isBooked).flatMap((r) => r.lines));
    const booked = lines.map((l) => {
      const all = sold.get(l.productId)!;
      const before = back.get(l.productId) ?? { quantity: ZERO, cost: ZERO };
      const quantity = before.quantity.plus(l.quantity);
      const costSoFar = round2(all.cost.times(quantity).div(all.quantity));
      const lineCOGS = D.max(costSoFar.minus(before.cost), 0);
      back.set(l.productId, { quantity, cost: before.cost.plus(lineCOGS) });
      return {
        ...l,
        lineTotal: round2(l.quantity.times(l.unitPrice)),
        lineCOGS,
        unitCost: l.quantity.isZero() ? ZERO : unitCostOf(lineCOGS, l.quantity),
      };
    });

    const basis = returnBasis(sale);
    const credited = returnAmounts(
      basis.sale,
      basis.prior,
      sumOf(booked.map((l) => l.lineTotal)).toNumber()
    );
    const net = new D(credited.net);
    const ppn = new D(credited.ppn);

    // A credit sale: the customer owes less. Any other: the money goes back out
    // of the cash or bank account it came into.
    const account = await postingAccounts(tx);
    const common = {
      date,
      reference: ret.number || sale.reference,
      sourceType: JournalSourceType.SALE_RETURN,
      createdById: userId,
    };
    const name = sale.reference ?? sale.id;
    const revenueEntry = await createJournalEntry(
      {
        ...common,
        memo: `Retur penjualan — ${name}${ret.reason ? ` (${ret.reason})` : ""}`,
        lines: [
          { accountId: account("salesDeductions"), debit: net.toNumber(), credit: 0 },
          ...(ppn.isZero()
            ? []
            : [{ accountId: account("ppnOut"), debit: ppn.toNumber(), credit: 0 }]),
          { accountId: sale.paymentAccountId, debit: 0, credit: net.plus(ppn).toNumber() },
        ],
        mayBeEmpty: true,
      },
      tx
    );

    // Damaged goods stay out of the stock, so their cost stays a cost.
    const good = booked
      .map((l) => ({ productId: l.productId, ...backInStock(l) }))
      .filter((l) => l.quantity.greaterThan(0));
    const totalCOGS = sumOf(good.map((l) => l.cost));
    let cogsJournalEntryId: string | null = null;
    if (good.length > 0) {
      const stock = await openStock(tx, good.map((l) => l.productId));
      for (const l of good) stock.putBack(l.productId, l.quantity, l.cost);
      await saveStock(tx, stock);
      cogsJournalEntryId = await postIfWorth(
        {
          ...common,
          memo: `Retur persediaan — ${name}`,
          lines: [
            { accountId: account("inventory"), debit: totalCOGS.toNumber(), credit: 0 },
            { accountId: account("cogs"), debit: 0, credit: totalCOGS.toNumber() },
          ],
        },
        tx
      );
    }

    for (const { id, quantity, damagedQty, lineTotal, lineCOGS, unitCost } of booked) {
      await tx.salesReturnLine.update({
        where: { id },
        data: { quantity, receivedQty: quantity, damagedQty, lineTotal, lineCOGS, unitCost },
      });
    }
    const discrepancy = booked.some((l) => !l.quantity.equals(l.announcedQty ?? l.quantity));
    await tx.salesReturn.update({
      where: { id: returnId },
      data: {
        date,
        totalAmount: net,
        ppnAmount: ppn,
        totalCOGS,
        restock: good.length > 0,
        settledToAR: sale.paymentAccount.code === POSTING_ACCOUNTS.receivable.code,
        revenueJournalEntryId: revenueEntry.id,
        cogsJournalEntryId,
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
        amount: net.plus(ppn),
        goods: booked.map((l) => ({
          productId: l.productId,
          expected: l.announcedQty,
          quantity: l.quantity,
          damaged: l.damagedQty,
        })),
        discrepancy,
      },
      userId,
      tx
    );
  });
}

/** Undo a return: its goods leave the shelf again and the invoice stands in full. */
export async function deleteSalesReturn(returnId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const { saleId } = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      select: { saleId: true },
    });
    await lockRow(tx, "Sale", saleId);
    const ret = await tx.salesReturn.findUniqueOrThrow({
      where: { id: returnId },
      include: { lines: { orderBy: { id: "asc" } }, customer: { select: { name: true } } },
    });
    // A return that never arrived did nothing yet.
    if (isBooked(ret)) await assertPeriodOpen(ret.date, userId, tx);

    if (ret.restock) {
      const good = ret.lines
        .map((l) => ({ productId: l.productId, ...backInStock(l) }))
        .filter((l) => l.quantity.greaterThan(0));
      const stock = await openStock(
        tx,
        good.map((l) => l.productId)
      );
      const leftStock = sumOf(good.map((l) => stock.undoPutBack(l.productId, l.quantity, l.cost)));
      await saveStock(tx, stock);
      await postStockDifference(
        {
          booked: ret.cogsJournalEntryId ? ret.totalCOGS : ZERO,
          leftStock,
          memo: `Hapus retur ${ret.number ?? ret.customer.name}: selisih nilai stok`,
          userId,
        },
        tx
      );
    }
    await tx.salesReturn.delete({ where: { id: returnId } });
    const entryIds = [ret.revenueJournalEntryId, ret.cogsJournalEntryId].filter(
      (id): id is string => !!id
    );
    await tx.journalEntry.deleteMany({ where: { id: { in: entryIds } } });
    await logAudit(
      "DELETE_SALE_RETURN",
      {
        returnId,
        saleId,
        number: ret.number,
        date: ret.date,
        customer: ret.customer.name,
        totalAmount: ret.totalAmount,
      },
      userId,
      tx
    );
  });
}

/** One page of the booked returns, and those the warehouse is still waiting for. */
export async function listSalesReturns(filter: ListFilter) {
  const { q, page } = filter;
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.SalesReturnWhereInput = {
    date: betweenDays(filter),
    OR: q ? [{ customer: { name: text } }, { number: text }, { reason: text }] : undefined,
  };
  const [waiting, rows, total] = await Promise.all([
    prisma.salesReturn.findMany({
      where: { ...where, revenueJournalEntryId: null },
      orderBy: { createdAt: "asc" },
      include: { customer: { select: { name: true } }, lines: { select: { quantity: true } } },
    }),
    prisma.salesReturn.findMany({
      where: { ...where, ...RETURN_POSTED },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { customer: { select: { name: true } } },
    }),
    prisma.salesReturn.count({ where: { ...where, ...RETURN_POSTED } }),
  ]);
  return { waiting, rows, total };
}

export async function getSalesReturn(id: string) {
  return prisma.salesReturn.findUnique({
    where: { id },
    include: {
      customer: true,
      sale: true,
      lines: { orderBy: { id: "asc" }, include: { product: true } },
    },
  });
}
