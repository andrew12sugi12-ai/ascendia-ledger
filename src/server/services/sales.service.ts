import { prisma } from "@/lib/prisma";
import { DeliveryNoteStatus, JournalSourceType, Prisma, SaleStatus } from "@/generated/prisma";
import { ppnOn, resolveSaleDiscount } from "@/lib/company";
import { amountIn, betweenDays, PAGE_SIZE, type ListFilter } from "@/lib/list-params";
import { UserError } from "@/server/errors";
import { isPosted, POSTED } from "@/server/sale-status";
import { logAudit } from "@/server/services/audit.service";
import { loadCustomerAccounts, openDocuments, openIds } from "@/server/services/balances.service";
import { invoiceNumber } from "@/server/services/invoice-number";
import {
  postIfWorth,
  syncJournalEntry,
  type JournalLineData,
} from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";
import {
  openStock,
  round2,
  saveStock,
  splitAmount,
  type StockBook,
} from "@/server/services/stock.service";

export type SaleFigures = {
  // PPN: when true, add an 11%-effective output VAT and (optionally) its NSFP.
  isPpn?: boolean;
  // Whole-nota discount (potongan): a % of the subtotal OR a fixed Rupiah amount.
  discountRatePct?: number | null;
  discountAmount?: number | null;
  lines: {
    productId: string;
    quantity: number;
    unitPrice: number;
  }[];
};

export type RecordSaleInput = SaleFigures & {
  date: Date;
  dueDate?: Date | null;
  customerId: string;
  salesmanId?: string | null;
  paymentAccountId: string;
  /** The invoice number; the next one of the series when empty. */
  reference?: string | null;
  /** The number of the customer's own order. */
  customerPo?: string | null;
  createdById: string;
  fakturNumber?: string | null;
};

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const D = Prisma.Decimal;
const ZERO = new D(0);

export const sumOf = (values: Decimal[]) => values.reduce((s, v) => s.plus(v), ZERO);

export const unitCostOf = (cost: Decimal, quantity: Decimal) =>
  quantity.isZero() ? ZERO : round2(cost.div(quantity));

/**
 * What an invoice comes to. The discount applies to the goods, PPN to what is
 * left, and the toko owes the two together. Direct sales, salesman orders and
 * edits all go through here, so they can never add up differently.
 */
export function saleFigures(input: SaleFigures) {
  const lines = input.lines.map((l) => {
    const quantity = new D(l.quantity);
    const unitPrice = new D(l.unitPrice);
    return {
      productId: l.productId,
      quantity,
      unitPrice,
      lineTotal: round2(quantity.times(unitPrice)),
    };
  });
  const subtotal = sumOf(lines.map((l) => l.lineTotal));
  const discount = resolveSaleDiscount(subtotal.toNumber(), input);
  const discountAmount = round2(new D(discount.amount));
  const totalAmount = subtotal.minus(discountAmount);
  const isPpn = !!input.isPpn;
  return {
    lines,
    figures: {
      totalAmount,
      discountAmount,
      discountRatePct: discount.ratePct,
      isPpn,
      ppnAmount: new D(isPpn ? ppnOn(totalAmount.toNumber()) : 0),
    },
  };
}

/** The two entries of a sale: what is earned, and what the goods cost. */
export async function saleEntries(
  tx: Tx,
  sale: {
    date: Date;
    reference?: string | null;
    paymentAccountId: string;
    userId: string;
    /** It started as a salesman's order. */
    fromOrder?: boolean;
    totalAmount: Decimal;
    discountAmount: Decimal;
    ppnAmount: Decimal;
    totalCOGS: Decimal;
  }
) {
  const account = await postingAccounts(tx);
  const hasPpn = sale.ppnAmount.greaterThan(0);
  const order = sale.fromOrder ? "approved order" : "";
  const note = [order, hasPpn ? "incl. PPN" : ""].filter(Boolean).join(", ");

  const earned: JournalLineData[] = [
    // What the customer owes or pays: net goods + PPN.
    {
      accountId: sale.paymentAccountId,
      debit: sale.totalAmount.plus(sale.ppnAmount).toNumber(),
      credit: 0,
    },
    // Revenue is credited before the discount...
    {
      accountId: account("sales"),
      debit: 0,
      credit: sale.totalAmount.plus(sale.discountAmount).toNumber(),
    },
  ];
  // ...and the potongan is deducted from it, so net revenue = the invoice total.
  if (sale.discountAmount.greaterThan(0)) {
    earned.push({
      accountId: account("salesDeductions"),
      debit: sale.discountAmount.toNumber(),
      credit: 0,
      description: "Potongan penjualan (nota)",
    });
  }
  // Output VAT, owed to DJP.
  if (hasPpn) {
    earned.push({ accountId: account("ppnOut"), debit: 0, credit: sale.ppnAmount.toNumber() });
  }

  const common = { date: sale.date, reference: sale.reference, createdById: sale.userId };
  return {
    revenue: {
      ...common,
      memo: `Sale to customer${note ? ` (${note})` : ""}`,
      sourceType: JournalSourceType.SALE_REVENUE,
      lines: earned,
    },
    cogs: {
      ...common,
      memo: `Cost of goods sold${order ? ` (${order})` : ""}`,
      sourceType: JournalSourceType.SALE_COGS,
      lines: [
        { accountId: account("cogs"), debit: sale.totalCOGS.toNumber(), credit: 0 },
        { accountId: account("inventory"), debit: 0, credit: sale.totalCOGS.toNumber() },
      ],
    },
  };
}

export async function recordSale(input: RecordSaleInput) {
  return prisma.$transaction(async (tx) => {
    await assertPeriodOpen(input.date, input.createdById, tx);
    const { lines, figures } = saleFigures(input);
    const stock = await openStock(
      tx,
      lines.map((l) => l.productId)
    );
    const saleLines = lines.map((line) => {
      const lineCOGS = stock.take(line.productId, line.quantity);
      return { ...line, lineCOGS, unitCost: unitCostOf(lineCOGS, line.quantity) };
    });
    await saveStock(tx, stock);
    const totalCOGS = sumOf(saleLines.map((l) => l.lineCOGS));

    const reference = await invoiceNumber(tx, { date: input.date, typed: input.reference });
    const entries = await saleEntries(tx, {
      ...figures,
      totalCOGS,
      date: input.date,
      reference,
      paymentAccountId: input.paymentAccountId,
      userId: input.createdById,
    });
    return tx.sale.create({
      data: {
        ...figures,
        totalCOGS,
        date: input.date,
        dueDate: input.dueDate ?? null,
        customerId: input.customerId,
        salesmanId: input.salesmanId || null,
        paymentAccountId: input.paymentAccountId,
        reference,
        customerPo: input.customerPo?.trim() || null,
        fakturNumber: input.fakturNumber?.trim() || null,
        revenueJournalEntryId: await postIfWorth(entries.revenue, tx),
        cogsJournalEntryId: await postIfWorth(entries.cogs, tx),
        createdById: input.createdById,
        lines: { create: saleLines },
      },
      include: { lines: { include: { product: true } }, customer: true },
    });
  });
}

// ── Changing a posted sale ──────────────────────────────────────────────────

const SALE_FOR_CHANGE = {
  lines: { orderBy: { id: "asc" } },
  customer: { select: { name: true } },
  revenueJournalEntry: { select: { date: true } },
  cogsJournalEntry: { select: { date: true } },
  salesReturns: { select: { id: true } },
  deliveryNotes: {
    where: { status: { not: DeliveryNoteStatus.CANCELLED } },
    select: { number: true },
  },
} satisfies Prisma.SaleInclude;

type SaleForChange = Prisma.SaleGetPayload<{ include: typeof SALE_FOR_CHANGE }>;

async function lockSale(tx: Tx, saleId: string): Promise<SaleForChange> {
  await lockRow(tx, "Sale", saleId);
  return tx.sale.findUniqueOrThrow({ where: { id: saleId }, include: SALE_FOR_CHANGE });
}

/** Every date at which a posted sale stands in the books. */
const bookedDates = (sale: SaleForChange) => [
  sale.date,
  sale.revenueJournalEntry?.date,
  sale.cogsJournalEntry?.date,
];

type Goods = Map<string, { quantity: Decimal; cost: Decimal }>;

/** Total quantity and cost per product; a product may be on several lines. */
function goodsOf(lines: { productId: string; quantity: Decimal; lineCOGS?: Decimal }[]): Goods {
  const goods: Goods = new Map();
  for (const l of lines) {
    const now = goods.get(l.productId) ?? { quantity: ZERO, cost: ZERO };
    goods.set(l.productId, {
      quantity: now.quantity.plus(l.quantity),
      cost: now.cost.plus(l.lineCOGS ?? 0),
    });
  }
  return goods;
}

/**
 * Move only the difference in goods, and return what each product now costs in
 * total. Units that stay sold keep the cost they were sold at.
 */
function moveDifference(stock: StockBook, before: Goods, after: Goods): Map<string, Decimal> {
  const cost = new Map<string, Decimal>();
  // Goods come back first, so that a swap of products can use their parts again.
  for (const [productId, was] of before) {
    const stays = after.get(productId)?.quantity ?? ZERO;
    const back = was.quantity.minus(stays);
    if (back.lessThanOrEqualTo(0)) {
      cost.set(productId, was.cost);
      continue;
    }
    const value = stays.isZero() ? was.cost : round2(was.cost.times(back).div(was.quantity));
    stock.putBack(productId, back, value);
    cost.set(productId, was.cost.minus(value));
  }
  for (const [productId, now] of after) {
    const extra = now.quantity.minus(before.get(productId)?.quantity ?? ZERO);
    if (extra.lessThanOrEqualTo(0)) continue;
    cost.set(productId, (cost.get(productId) ?? ZERO).plus(stock.take(productId, extra)));
  }
  return cost;
}

const lineKeys = (lines: { productId: string; quantity: Decimal; unitPrice: Decimal }[]) =>
  lines
    .map((l) => `${l.productId}|${l.quantity.toString()}|${l.unitPrice.toString()}`)
    .sort()
    .join();

/**
 * Change a posted sale. It stays the same record: who made it, its status, its
 * surat jalan and every link to it are kept, and only the goods that differ move.
 */
export async function updateSale(
  saleId: string,
  input: Omit<RecordSaleInput, "createdById">,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const sale = await lockSale(tx, saleId);
    if (!isPosted(sale.status)) {
      throw new UserError(
        "Only an approved sale can be edited.",
        "Hanya penjualan yang sudah disetujui yang bisa diubah."
      );
    }
    await assertPeriodOpen([...bookedDates(sale), input.date], userId, tx);

    const { lines, figures } = saleFigures(input);
    const before = goodsOf(sale.lines);
    const after = goodsOf(lines);
    const sameLines = lineKeys(sale.lines) === lineKeys(lines);
    const sameGoods =
      before.size === after.size &&
      [...before].every(([id, was]) => after.get(id)?.quantity.equals(was.quantity));
    const sameAmounts =
      sameLines &&
      sale.isPpn === figures.isPpn &&
      sale.totalAmount.equals(figures.totalAmount) &&
      sale.discountAmount.equals(figures.discountAmount);

    // A return was worked out from this invoice's amounts, and a surat jalan
    // lists its goods. Neither may silently stop matching the invoice.
    if (
      sale.salesReturns.length > 0 &&
      !(
        sameAmounts &&
        sale.customerId === input.customerId &&
        sale.paymentAccountId === input.paymentAccountId
      )
    ) {
      throw new UserError(
        "This sale has a return, so its goods, prices, customer and payment account can't change. Delete the return first.",
        "Penjualan ini sudah punya retur, jadi barang, harga, pelanggan, dan akun pembayarannya tidak bisa diubah. Hapus returnya dulu."
      );
    }
    const note = sale.deliveryNotes[0];
    if (note && !(sameGoods && sale.customerId === input.customerId)) {
      throw new UserError(
        `Surat jalan ${note.number} was made for this sale, so its goods and customer can't change. Cancel the surat jalan first.`,
        `Sudah ada surat jalan ${note.number} untuk penjualan ini, jadi barang dan pelanggannya tidak bisa diubah. Batalkan surat jalannya dulu.`
      );
    }

    let totalCOGS = sale.totalCOGS;
    if (!sameLines) {
      const stock = await openStock(tx, [...before.keys(), ...after.keys()]);
      const costs = moveDifference(stock, before, after);
      await saveStock(tx, stock);

      const newLines = lines.map((l) => ({ ...l, lineCOGS: ZERO }));
      for (const productId of after.keys()) {
        const own = newLines.filter((l) => l.productId === productId);
        const shares = splitAmount(
          costs.get(productId) ?? ZERO,
          own.map((l) => l.quantity)
        );
        own.forEach((l, i) => (l.lineCOGS = shares[i]));
      }
      totalCOGS = sumOf(newLines.map((l) => l.lineCOGS));
      await tx.saleLine.deleteMany({ where: { saleId } });
      await tx.saleLine.createMany({
        data: newLines.map((l) => ({ ...l, saleId, unitCost: unitCostOf(l.lineCOGS, l.quantity) })),
      });
    }

    const reference = await invoiceNumber(tx, {
      date: input.date,
      typed: input.reference,
      saleId,
      current: sale.reference,
    });
    const entries = await saleEntries(tx, {
      ...figures,
      totalCOGS,
      date: input.date,
      reference,
      paymentAccountId: input.paymentAccountId,
      userId,
      fromOrder: !!sale.approvedAt,
    });
    await tx.sale.update({
      where: { id: saleId },
      data: {
        ...figures,
        totalCOGS,
        date: input.date,
        dueDate: input.dueDate ?? null,
        customerId: input.customerId,
        salesmanId: input.salesmanId || null,
        paymentAccountId: input.paymentAccountId,
        reference,
        customerPo: input.customerPo?.trim() || null,
        fakturNumber: input.fakturNumber?.trim() || null,
        revenueJournalEntryId: await syncJournalEntry(
          sale.revenueJournalEntryId,
          entries.revenue,
          tx
        ),
        cogsJournalEntryId: await syncJournalEntry(sale.cogsJournalEntryId, entries.cogs, tx),
      },
    });
    await logAudit(
      "UPDATE_SALE",
      {
        saleId,
        customer: sale.customer.name,
        reference,
        before: {
          reference: sale.reference,
          date: sale.date,
          totalAmount: sale.totalAmount,
          ppnAmount: sale.ppnAmount,
          totalCOGS: sale.totalCOGS,
        },
        after: {
          date: input.date,
          totalAmount: figures.totalAmount,
          ppnAmount: figures.ppnAmount,
          totalCOGS,
        },
      },
      userId,
      tx
    );
    return { id: saleId };
  });
}

/** Remove a sale and everything it did: its goods come back, its entries go. */
export async function deleteSale(saleId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const sale = await lockSale(tx, saleId);
    // A waiting order holds a stock reservation, which rejecting it lets go of.
    if (sale.status === SaleStatus.PENDING) {
      throw new UserError(
        "An order that is waiting for approval must be rejected, not deleted.",
        "Order yang menunggu persetujuan harus ditolak, bukan dihapus."
      );
    }
    if (sale.salesReturns.length > 0) {
      throw new UserError(
        "This sale has a return. Delete the return first, then the sale.",
        "Penjualan ini punya retur. Hapus returnya dulu, baru penjualannya."
      );
    }
    const note = sale.deliveryNotes[0];
    if (note) {
      throw new UserError(
        `Surat jalan ${note.number} was made for this sale. Cancel the surat jalan first, then delete the sale.`,
        `Sudah ada surat jalan ${note.number} untuk penjualan ini. Batalkan surat jalannya dulu, baru hapus penjualannya.`
      );
    }

    // A rejected order never took stock out or reached the books.
    if (isPosted(sale.status)) {
      await assertPeriodOpen(bookedDates(sale), userId, tx);
      const stock = await openStock(
        tx,
        sale.lines.map((l) => l.productId)
      );
      for (const line of sale.lines) stock.putBack(line.productId, line.quantity, line.lineCOGS);
      await saveStock(tx, stock);
    }

    // Only cancelled ones are left at this point.
    await tx.deliveryNote.deleteMany({ where: { saleId } });
    await tx.sale.delete({ where: { id: saleId } });
    const entryIds = [sale.revenueJournalEntryId, sale.cogsJournalEntryId].filter(
      (id): id is string => !!id
    );
    await tx.journalEntry.deleteMany({ where: { id: { in: entryIds } } });

    await logAudit(
      "DELETE_SALE",
      {
        saleId,
        date: sale.date,
        customer: sale.customer.name,
        reference: sale.reference,
        totalAmount: sale.totalAmount,
        totalCOGS: sale.totalCOGS,
        lines: sale.lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitPrice: l.unitPrice,
        })),
      },
      userId,
      tx
    );
  });
}

/** One page of the sales list, with what is still unpaid on each invoice. */
export async function listSales(filter: ListFilter) {
  const { q, status, page } = filter;
  const onlyOpen = status === "unpaid" || status === "overdue";
  const all = onlyOpen ? openDocuments(await loadCustomerAccounts()) : null;
  const amount = amountIn(q);
  const text = { contains: q, mode: "insensitive" } as const;
  const where: Prisma.SaleWhereInput = {
    date: betweenDays(filter),
    id: all ? { in: openIds(all, status === "overdue") } : undefined,
    status:
      status === "waiting"
        ? SaleStatus.PENDING
        : status === "rejected"
          ? SaleStatus.REJECTED
          : undefined,
    OR: q
      ? [
          { customer: { name: text } },
          { reference: text },
          { customerPo: text },
          { fakturNumber: text },
          // An invoice without a number of its own is known by the start of its id.
          { id: { startsWith: q.toLowerCase() } },
          ...(amount ? [{ totalAmount: amount }] : []),
        ]
      : undefined,
  };
  const [rows, total, sum] = await Promise.all([
    prisma.sale.findMany({
      where,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { customer: { select: { name: true } }, paymentAccount: { select: { code: true } } },
    }),
    prisma.sale.count({ where }),
    prisma.sale.aggregate({
      where: { AND: [where, { status: { in: POSTED } }] },
      _sum: { totalAmount: true, ppnAmount: true },
    }),
  ]);
  const open =
    all ??
    openDocuments(await loadCustomerAccounts({ id: { in: rows.map((r) => r.customerId) } }));
  return {
    total,
    amount: Number(sum._sum.totalAmount ?? 0) + Number(sum._sum.ppnAmount ?? 0),
    rows: rows.map((r) => ({
      id: r.id,
      date: r.date,
      dueDate: r.dueDate,
      status: r.status,
      reference: r.reference,
      customerPo: r.customerPo,
      customer: r.customer.name,
      total: Number(r.totalAmount) + Number(r.ppnAmount),
      open: open.get(r.id) ?? null,
    })),
  };
}

export async function getSale(id: string) {
  return prisma.sale.findUnique({
    where: { id },
    include: {
      customer: true,
      salesman: true,
      paymentAccount: true,
      revenueJournalEntry: { include: { lines: { include: { account: true } } } },
      cogsJournalEntry: { include: { lines: { include: { account: true } } } },
      lines: {
        orderBy: { id: "asc" },
        include: { product: true },
      },
      salesReturns: { orderBy: { date: "asc" } },
      deliveryNotes: {
        where: { status: { not: DeliveryNoteStatus.CANCELLED } },
        orderBy: { createdAt: "asc" },
        include: {
          lines: {
            orderBy: { id: "asc" },
            include: { product: { select: { sku: true, name: true } } },
          },
        },
      },
    },
  });
}
