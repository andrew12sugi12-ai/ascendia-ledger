import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { businessDay } from "@/lib/report-dates";
import { returnAmounts } from "@/lib/sale-return";
import { UserError } from "@/server/errors";
import { isPosted } from "@/server/sale-status";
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
  date: Date;
  reason?: string | null;
  number?: string | null;
  restock: boolean;
  lines: { saleLineId: string; quantity: number }[];
  createdById: string;
};

/** What a sale charged, and what its returns already gave back. */
export function returnBasis(sale: {
  totalAmount: Decimal;
  discountAmount: Decimal;
  ppnAmount: Decimal;
  salesReturns: { totalAmount: Decimal; ppnAmount: Decimal; lines: { lineTotal: Decimal }[] }[];
}) {
  const total = (amounts: Decimal[]) => sumOf(amounts).toNumber();
  return {
    sale: {
      gross: total([sale.totalAmount, sale.discountAmount]),
      net: sale.totalAmount.toNumber(),
      ppn: sale.ppnAmount.toNumber(),
    },
    prior: {
      gross: total(sale.salesReturns.flatMap((r) => r.lines.map((l) => l.lineTotal))),
      net: total(sale.salesReturns.map((r) => r.totalAmount)),
      ppn: total(sale.salesReturns.map((r) => r.ppnAmount)),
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

export async function recordSalesReturn(input: SalesReturnInput) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Sale", input.saleId);
    const sale = await tx.sale.findUniqueOrThrow({
      where: { id: input.saleId },
      include: {
        lines: true,
        paymentAccount: true,
        salesReturns: { include: { lines: true } },
      },
    });
    // Goods can only come back from a sale that actually left.
    if (!isPosted(sale.status)) {
      throw new UserError(
        "Only an approved sale can be returned.",
        "Hanya penjualan yang sudah disetujui yang bisa diretur."
      );
    }
    if (businessDay(input.date) < businessDay(sale.date)) {
      throw new UserError(
        "The return can't be dated before the sale.",
        "Tanggal retur tidak boleh sebelum tanggal penjualan."
      );
    }
    await assertPeriodOpen(input.date, input.createdById, tx);

    // What was sold, and what already came back, per product.
    const sold = new Map<string, { quantity: Decimal; cost: Decimal }>();
    for (const l of sale.lines) {
      const now = sold.get(l.productId) ?? { quantity: ZERO, cost: ZERO };
      sold.set(l.productId, {
        quantity: now.quantity.plus(l.quantity),
        cost: now.cost.plus(l.lineCOGS),
      });
    }
    const back = new Map<string, { quantity: Decimal; cost: Decimal }>();
    const priorLines = sale.salesReturns.flatMap((r) => r.lines);
    for (const l of priorLines) {
      const now = back.get(l.productId) ?? { quantity: ZERO, cost: ZERO };
      back.set(l.productId, {
        quantity: now.quantity.plus(l.quantity),
        cost: now.cost.plus(l.lineCOGS),
      });
    }

    const returnLines = input.lines
      .filter((l) => l.quantity > 0)
      .map((wanted) => {
        const line = sale.lines.find((l) => l.id === wanted.saleLineId);
        if (!line) {
          throw new UserError(
            "This sale was changed in the meantime. Reload the page and try again.",
            "Penjualan ini baru saja diubah. Muat ulang halaman lalu coba lagi."
          );
        }
        const quantity = new D(wanted.quantity);
        const all = sold.get(line.productId)!;
        const before = back.get(line.productId) ?? { quantity: ZERO, cost: ZERO };
        const total = before.quantity.plus(quantity);
        if (quantity.greaterThan(line.quantity) || total.greaterThan(all.quantity)) {
          throw new UserError(
            "More is being returned than was sold.",
            "Jumlah retur melebihi jumlah yang terjual."
          );
        }
        // The goods come back at the cost they left with.
        const costSoFar = round2(all.cost.times(total).div(all.quantity));
        const lineCOGS = D.max(costSoFar.minus(before.cost), 0);
        back.set(line.productId, { quantity: total, cost: before.cost.plus(lineCOGS) });
        return {
          productId: line.productId,
          quantity,
          unitPrice: line.unitPrice,
          lineTotal: round2(quantity.times(line.unitPrice)),
          lineCOGS,
          unitCost: unitCostOf(lineCOGS, quantity),
        };
      });
    if (returnLines.length === 0) {
      throw new UserError("Nothing selected to return", "Belum ada barang yang diretur");
    }

    const basis = returnBasis(sale);
    const credited = returnAmounts(
      basis.sale,
      basis.prior,
      sumOf(returnLines.map((l) => l.lineTotal)).toNumber()
    );
    const net = new D(credited.net);
    const ppn = new D(credited.ppn);
    const totalCOGS = sumOf(returnLines.map((l) => l.lineCOGS));

    // A credit sale: the customer owes less. Any other: the money goes back out
    // of the cash or bank account it came into.
    const settledToAR = sale.paymentAccount.code === POSTING_ACCOUNTS.receivable.code;
    const account = await postingAccounts(tx);
    const common = {
      date: input.date,
      reference: input.number || sale.reference,
      sourceType: JournalSourceType.SALE_RETURN,
      createdById: input.createdById,
    };
    const name = sale.reference ?? sale.id;
    const revenueEntry = await createJournalEntry(
      {
        ...common,
        memo: `Retur penjualan — ${name}${input.reason ? ` (${input.reason})` : ""}`,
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

    let cogsJournalEntryId: string | null = null;
    if (input.restock) {
      const stock = await openStock(
        tx,
        returnLines.map((l) => l.productId)
      );
      for (const l of returnLines) stock.putBack(l.productId, l.quantity, l.lineCOGS);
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

    return tx.salesReturn.create({
      data: {
        number: input.number?.trim() || null,
        date: input.date,
        saleId: sale.id,
        customerId: sale.customerId,
        reason: input.reason?.trim() || null,
        totalAmount: net,
        ppnAmount: ppn,
        totalCOGS,
        restock: input.restock,
        settledToAR,
        revenueJournalEntryId: revenueEntry.id,
        cogsJournalEntryId,
        createdById: input.createdById,
        lines: { create: returnLines },
      },
    });
  });
}

/** Undo a return: the goods leave the shelf again and the invoice stands in full. */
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
    await assertPeriodOpen(ret.date, userId, tx);

    if (ret.restock) {
      const stock = await openStock(
        tx,
        ret.lines.map((l) => l.productId)
      );
      const leftStock = sumOf(
        ret.lines.map((l) => stock.undoPutBack(l.productId, l.quantity, l.lineCOGS))
      );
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

/** One page of the list of returns. */
export async function listSalesReturns(filter: ListFilter) {
  const { q, page } = filter;
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.SalesReturnWhereInput = {
    date: betweenDays(filter),
    OR: q ? [{ customer: { name: text } }, { number: text }, { reason: text }] : undefined,
  };
  const [rows, total] = await Promise.all([
    prisma.salesReturn.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { customer: { select: { name: true } } },
    }),
    prisma.salesReturn.count({ where }),
  ]);
  return { rows, total };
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
