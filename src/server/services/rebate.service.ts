import { prisma } from "@/lib/prisma";
import {
  JournalSourceType,
  PaymentType,
  RebateStatus,
  type Prisma,
} from "@/generated/prisma";
import { businessToday } from "@/lib/report-dates";
import { UserError } from "@/server/errors";
import { POSTED, RETURN_POSTED } from "@/server/sale-status";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { POSTING_ACCOUNTS, postingAccounts } from "@/server/services/posting-accounts";

const AR_ACCOUNT_CODE = POSTING_ACCOUNTS.receivable.code;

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
  const [customer, quarterSales, quarterReturns, billedThrough, receipts, returns, appliedRebates] =
    await Promise.all([
      prisma.customer.findUnique({ where: { id: customerId }, select: { openingBalance: true } }),
      // Eligible volume: credit sales dated in the quarter, before PPN.
      prisma.sale.aggregate({
        where: { customerId, status: { in: POSTED }, paymentAccount: { code: AR_ACCOUNT_CODE }, date: { gte: start, lt: end } },
        _sum: { totalAmount: true },
      }),
      // Goods that came back from those sales earn no rebate.
      prisma.salesReturn.aggregate({
        where: {
          ...RETURN_POSTED, settledToAR: true,
          sale: { customerId, status: { in: POSTED }, date: { gte: start, lt: end } },
        },
        _sum: { totalAmount: true },
      }),
      // Everything billed (incl. PPN) through the end of the quarter.
      prisma.sale.aggregate({
        where: { customerId, status: { in: POSTED }, paymentAccount: { code: AR_ACCOUNT_CODE }, date: { lt: end } },
        _sum: { totalAmount: true, ppnAmount: true },
      }),
      prisma.payment.aggregate({
        where: { customerId, type: PaymentType.CUSTOMER_RECEIPT, OR: [{ giroStatus: null }, { giroStatus: { not: "BOUNCED" } }] },
        _sum: { amount: true },
      }),
      prisma.salesReturn.aggregate({
        where: { customerId, ...RETURN_POSTED, settledToAR: true },
        _sum: { totalAmount: true, ppnAmount: true },
      }),
      prisma.customerRebate.aggregate({
        where: { customerId, status: RebateStatus.APPLIED },
        _sum: { amount: true },
      }),
    ]);

  const basisAmount =
    Number(quarterSales._sum.totalAmount ?? 0) - Number(quarterReturns._sum.totalAmount ?? 0);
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

const isOpen = (r: { status: RebateStatus }) =>
  r.status === RebateStatus.PENDING || r.status === RebateStatus.RELEASABLE;

/**
 * A customer's rebates. Whether an open one may be given is looked up now: a
 * payment may have come in, or a giro bounced, since it was made.
 */
export async function listCustomerRebates(customerId: string) {
  const rebates = await prisma.customerRebate.findMany({
    where: { customerId },
    orderBy: [{ year: "desc" }, { quarter: "desc" }, { createdAt: "desc" }],
  });
  return Promise.all(
    rebates.map(async (r) => {
      if (!isOpen(r)) return r;
      const { quarterPaid } = await getRebateBasis(customerId, r.year, r.quarter);
      return { ...r, status: quarterPaid ? RebateStatus.RELEASABLE : RebateStatus.PENDING };
    })
  );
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
  const existing = await prisma.customerRebate.findUnique({
    where: {
      customerId_year_quarter: {
        customerId: input.customerId,
        year: input.year,
        quarter: input.quarter,
      },
    },
  });
  if (existing) {
    throw new UserError(
      "This customer already has a rebate for that quarter.",
      "Pelanggan ini sudah punya rabat untuk kuartal itu."
    );
  }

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

async function lockRebate(tx: Prisma.TransactionClient, id: string) {
  await lockRow(tx, "CustomerRebate", id);
  return tx.customerRebate.findUniqueOrThrow({
    where: { id },
    include: { customer: { select: { name: true } } },
  });
}

const alreadyApplied = () =>
  new UserError(
    "This rebate was already applied to the customer's account. Reload the page.",
    "Rabat ini sudah dipotongkan ke piutang pelanggan. Muat ulang halaman."
  );

// Apply a released rebate as a credit on the customer's account: Dr Sales
// Discount / Cr AR. The credit then nets against the customer's next invoice.
export async function applyRebate(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRebate(tx, id);
    if (r.status === RebateStatus.APPLIED) throw alreadyApplied();
    if (!isOpen(r) || !(await getRebateBasis(r.customerId, r.year, r.quarter)).quarterPaid) {
      throw new UserError(
        "This rebate can't be applied yet: the invoices of that quarter must be fully paid first.",
        "Rabat ini belum bisa dipakai: faktur kuartal itu harus lunas dulu."
      );
    }
    const account = await postingAccounts(tx);
    const amount = Number(r.amount);
    const date = businessToday();
    const entry = await createJournalEntry(
      {
        date,
        memo: `Rabat volume ${r.customer.name} ${r.year} Q${r.quarter}`,
        reference: `REBATE-${r.id.slice(0, 8).toUpperCase()}`,
        sourceType: JournalSourceType.REBATE,
        createdById: userId,
        lines: [
          {
            accountId: account("salesDeductions"),
            debit: amount,
            credit: 0,
            description: "Rabat volume (potongan penjualan)",
          },
          {
            accountId: account("receivable"),
            debit: 0,
            credit: amount,
            description: "Kredit rabat ke piutang pelanggan",
          },
        ],
      },
      tx
    );
    await tx.customerRebate.update({
      where: { id },
      data: { status: RebateStatus.APPLIED, appliedAt: date, journalEntryId: entry.id },
    });
    await logAudit(
      "APPLY_REBATE",
      { rebateId: id, customer: r.customer.name, year: r.year, quarter: r.quarter, amount },
      userId,
      tx
    );
  });
}

/** Take an applied rebate back off the customer's account. */
export async function undoRebate(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRebate(tx, id);
    if (r.status !== RebateStatus.APPLIED) {
      throw new UserError(
        "This rebate is not applied. Reload the page.",
        "Rabat ini belum dipakai. Muat ulang halaman."
      );
    }
    if (r.journalEntryId) {
      const entry = await tx.journalEntry.findUniqueOrThrow({ where: { id: r.journalEntryId } });
      await assertPeriodOpen(entry.date, userId, tx);
      await tx.journalEntry.delete({ where: { id: entry.id } });
    }
    await tx.customerRebate.update({
      where: { id },
      data: { status: RebateStatus.RELEASABLE, appliedAt: null, journalEntryId: null },
    });
    await logAudit(
      "UNDO_REBATE",
      { rebateId: id, customer: r.customer.name, year: r.year, quarter: r.quarter, amount: r.amount },
      userId,
      tx
    );
  });
}

export async function forfeitRebate(id: string, note: string | null, userId: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRebate(tx, id);
    if (r.status === RebateStatus.APPLIED) throw alreadyApplied();
    await tx.customerRebate.update({
      where: { id },
      data: { status: RebateStatus.FORFEITED, note: note ?? r.note },
    });
    await logAudit(
      "FORFEIT_REBATE",
      { rebateId: id, customer: r.customer.name, year: r.year, quarter: r.quarter, amount: r.amount },
      userId,
      tx
    );
  });
}

// Delete a draft rebate (not one already posted to the books).
export async function deleteRebate(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRebate(tx, id);
    if (r.status === RebateStatus.APPLIED) throw alreadyApplied();
    await tx.customerRebate.delete({ where: { id } });
    await logAudit(
      "DELETE_REBATE",
      { rebateId: id, customer: r.customer.name, year: r.year, quarter: r.quarter, amount: r.amount },
      userId,
      tx
    );
  });
}
