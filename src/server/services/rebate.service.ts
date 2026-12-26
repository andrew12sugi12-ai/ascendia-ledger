import { prisma } from "@/lib/prisma";
import { JournalSourceType, PaymentType, RebateStatus } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";

const AR_ACCOUNT_CODE = "1100"; // Piutang Dagang
// Rebates are a sales discount (potongan penjualan) — booked to the same
// contra-revenue account as returns & discounts.
const SALES_DISCOUNT_ACCOUNT_CODE = "4900"; // Retur & Potongan Penjualan

// Quarter 1..4 → [start, endExclusive) in local time.
export function getQuarterBounds(year: number, quarter: number) {
  const startMonth = (quarter - 1) * 3;
  const start = new Date(year, startMonth, 1, 0, 0, 0, 0);
  const end = new Date(year, startMonth + 3, 1, 0, 0, 0, 0);
  return { start, end };
}

// The eligible sales for a customer's quarter (before PPN), plus whether that
// quarter's invoices are all paid — the gate for releasing the rebate. Credits
// are applied oldest-first (FIFO), so a quarter is fully paid once total credits
// cover everything billed through the end of that quarter.
export async function getRebateBasis(customerId: string, year: number, quarter: number) {
  const { start, end } = getQuarterBounds(year, quarter);
  const [customer, quarterSales, billedThrough, receipts, returns, appliedRebates] =
    await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId }, select: { openingBalance: true } }),
      // Eligible volume: credit sales dated in the quarter, before PPN.
      prisma.sale.aggregate({
        where: { customerId, paymentAccount: { code: AR_ACCOUNT_CODE }, date: { gte: start, lt: end } },
        _sum: { totalAmount: true },
      }),
      // Everything billed (incl. PPN) through the end of the quarter.
      prisma.sale.aggregate({
        where: { customerId, paymentAccount: { code: AR_ACCOUNT_CODE }, date: { lt: end } },
        _sum: { totalAmount: true, ppnAmount: true },
      }),
      prisma.payment.aggregate({
        where: { customerId, type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
        _sum: { amount: true },
      }),
      prisma.salesReturn.aggregate({
        where: { customerId, settledToAR: true },
        _sum: { totalAmount: true, ppnAmount: true },
      }),
      prisma.customerRebate.aggregate({
        where: { customerId, status: RebateStatus.APPLIED },
        _sum: { amount: true },
      }),
    ]);

  const basisAmount = Number(quarterSales._sum.totalAmount ?? 0);
  const opening = Math.max(0, Number(customer?.openingBalance ?? 0));
  const billed =
    opening +
    Number(billedThrough._sum.totalAmount ?? 0) +
    Number(billedThrough._sum.ppnAmount ?? 0);
  const creditsToDate =
    Number(receipts._sum.amount ?? 0) +
    Number(returns._sum.totalAmount ?? 0) +
    Number(returns._sum.ppnAmount ?? 0) +
    Number(appliedRebates._sum.amount ?? 0);
  const quarterPaid = creditsToDate + 0.005 >= billed;

  return { basisAmount, billedThroughQuarterEnd: billed, creditsToDate, quarterPaid };
}

export async function listRebates() {
  return prisma.customerRebate.findMany({
    include: { customer: { select: { id: true, name: true } } },
    orderBy: [{ year: "desc" }, { quarter: "desc" }, { createdAt: "desc" }],
  });
}

export async function listCustomerRebates(customerId: string) {
  return prisma.customerRebate.findMany({
    where: { customerId },
    orderBy: [{ year: "desc" }, { quarter: "desc" }, { createdAt: "desc" }],
  });
}

export async function getRebate(id: string) {
  return prisma.customerRebate.findUnique({
    where: { id },
    include: { customer: { select: { id: true, name: true } } },
  });
}

export type CreateRebateInput = {
  customerId: string;
  year: number;
  quarter: number;
  amount: number;
  ratePct?: number | null;
  note?: string | null;
  createdById: string;
};

export async function createRebate(input: CreateRebateInput) {
  if (input.quarter < 1 || input.quarter > 4) throw new Error("Quarter must be 1–4");
  if (!(input.amount > 0)) throw new Error("Rebate amount must be greater than zero");

  const existing = await prisma.customerRebate.findUnique({
    where: { customerId_year_quarter: { customerId: input.customerId, year: input.year, quarter: input.quarter } },
  });
  if (existing) throw new Error("A rebate already exists for this customer and quarter");

  const basis = await getRebateBasis(input.customerId, input.year, input.quarter);
  return prisma.customerRebate.create({
    data: {
      customerId: input.customerId,
      year: input.year,
      quarter: input.quarter,
      basisAmount: basis.basisAmount,
      ratePct: input.ratePct ?? null,
      amount: input.amount,
      status: basis.quarterPaid ? RebateStatus.RELEASABLE : RebateStatus.PENDING,
      note: input.note ?? null,
      createdById: input.createdById,
    },
  });
}

// Re-check the release gate for a PENDING/RELEASABLE rebate and flip its status.
export async function refreshRebateStatus(id: string) {
  const r = await prisma.customerRebate.findUniqueOrThrow({ where: { id } });
  if (r.status === RebateStatus.APPLIED || r.status === RebateStatus.FORFEITED) return r;
  const basis = await getRebateBasis(r.customerId, r.year, r.quarter);
  const next = basis.quarterPaid ? RebateStatus.RELEASABLE : RebateStatus.PENDING;
  if (next === r.status) return r;
  return prisma.customerRebate.update({ where: { id }, data: { status: next } });
}

// Apply a released rebate as a credit on the customer's account: Dr Sales
// Discount / Cr AR. The credit then nets against the customer's next invoice.
export async function applyRebate(id: string, opts: { date?: Date; createdById: string }) {
  const r = await prisma.customerRebate.findUniqueOrThrow({
    where: { id },
    include: { customer: { select: { name: true } } },
  });
  if (r.status === RebateStatus.APPLIED) throw new Error("This rebate has already been applied");
  if (r.status === RebateStatus.FORFEITED) throw new Error("This rebate was forfeited");
  if (r.status !== RebateStatus.RELEASABLE) {
    throw new Error("This rebate is not releasable yet — the quarter's invoices must be fully paid first");
  }

  const [arAccount, discountAccount] = await Promise.all([
    prisma.account.findUnique({ where: { code: AR_ACCOUNT_CODE } }),
    prisma.account.findUnique({ where: { code: SALES_DISCOUNT_ACCOUNT_CODE } }),
  ]);
  if (!arAccount) throw new Error(`Account ${AR_ACCOUNT_CODE} (Piutang Dagang) not found`);
  if (!discountAccount) throw new Error(`Account ${SALES_DISCOUNT_ACCOUNT_CODE} (Retur & Potongan Penjualan) not found`);

  const amount = Number(r.amount);
  const date = opts.date ?? new Date();

  return prisma.$transaction(async (tx) => {
    const entry = await createJournalEntry(
      {
        date,
        memo: `Rabat volume ${r.customer.name} ${r.year} Q${r.quarter}`,
        reference: `REBATE-${r.id.slice(0, 8).toUpperCase()}`,
        sourceType: JournalSourceType.REBATE,
        createdById: opts.createdById,
        lines: [
          { accountId: discountAccount.id, debit: amount, credit: 0, description: "Rabat volume (potongan penjualan)" },
          { accountId: arAccount.id, debit: 0, credit: amount, description: "Kredit rabat ke piutang pelanggan" },
        ],
      },
      tx
    );
    return tx.customerRebate.update({
      where: { id },
      data: { status: RebateStatus.APPLIED, appliedAt: date, journalEntryId: entry.id },
    });
  });
}

export async function forfeitRebate(id: string, note?: string | null) {
  const r = await prisma.customerRebate.findUniqueOrThrow({ where: { id } });
  if (r.status === RebateStatus.APPLIED) throw new Error("An applied rebate cannot be forfeited");
  return prisma.customerRebate.update({
    where: { id },
    data: { status: RebateStatus.FORFEITED, note: note ?? r.note },
  });
}

// Delete a draft rebate (not one already posted to the books).
export async function deleteRebate(id: string) {
  const r = await prisma.customerRebate.findUniqueOrThrow({ where: { id } });
  if (r.status === RebateStatus.APPLIED) {
    throw new Error("An applied rebate is posted to the books and cannot be deleted");
  }
  return prisma.customerRebate.delete({ where: { id } });
}
