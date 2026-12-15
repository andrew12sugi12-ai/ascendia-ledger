import { prisma } from "@/lib/prisma";
import {
  JournalSourceType,
  Prisma,
  type LoanInterestMethod,
  type LoanRepaymentFrequency,
  type LoanLenderType,
  type LoanRateType,
} from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";
import { buildSchedule, round2 } from "@/lib/loan-schedule";

export { buildSchedule } from "@/lib/loan-schedule";
export type { ScheduleRow, ScheduleParams } from "@/lib/loan-schedule";

export type CreateLoanInput = {
  reference?: string | null;
  lenderName: string;
  lenderType: LoanLenderType;
  principal: number;
  annualInterestRate: number; // fraction
  rateType: LoanRateType;
  interestMethod: LoanInterestMethod;
  frequency: LoanRepaymentFrequency;
  termMonths: number;
  startDate: Date;
  firstDueDate: Date;
  loanAccountId: string; // liability (e.g. 2100 Hutang Bank)
  disbursementAccountId: string; // where the cash landed (bank/cash)
  interestAccountId: string; // interest expense (6080)
  notes?: string | null;
  createdById: string;
};

/**
 * Create a loan, generate its repayment schedule, and post the drawdown
 * journal: Dr disbursement (cash/bank in) / Cr loan payable (liability up).
 */
export async function createLoan(input: CreateLoanInput): Promise<{ loanId: string }> {
  const principal = round2(input.principal);
  if (principal <= 0) throw new Error("Loan principal must be greater than zero.");
  if (input.termMonths <= 0) throw new Error("Loan term must be at least one month.");
  if (input.annualInterestRate < 0) throw new Error("Interest rate cannot be negative.");

  const schedule = buildSchedule({
    principal,
    annualInterestRate: input.annualInterestRate,
    interestMethod: input.interestMethod,
    frequency: input.frequency,
    termMonths: input.termMonths,
    firstDueDate: input.firstDueDate,
  });

  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.create({
      data: {
        reference: input.reference ?? null,
        lenderName: input.lenderName,
        lenderType: input.lenderType,
        principal: new Prisma.Decimal(principal),
        annualInterestRate: new Prisma.Decimal(input.annualInterestRate),
        rateType: input.rateType,
        interestMethod: input.interestMethod,
        frequency: input.frequency,
        termMonths: input.termMonths,
        startDate: input.startDate,
        firstDueDate: input.firstDueDate,
        loanAccountId: input.loanAccountId,
        disbursementAccountId: input.disbursementAccountId,
        interestAccountId: input.interestAccountId,
        notes: input.notes ?? null,
        createdById: input.createdById,
        installments: {
          create: schedule.map((s) => ({
            sequence: s.sequence,
            dueDate: s.dueDate,
            principalDue: new Prisma.Decimal(s.principalDue),
            interestDue: new Prisma.Decimal(s.interestDue),
            totalDue: new Prisma.Decimal(s.totalDue),
          })),
        },
      },
    });

    const je = await createJournalEntry(
      {
        date: input.startDate,
        sourceType: JournalSourceType.LOAN_DISBURSEMENT,
        reference: input.reference ?? null,
        memo: `Loan drawdown — ${input.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: input.disbursementAccountId, debit: principal, credit: 0 },
          { accountId: input.loanAccountId, debit: 0, credit: principal },
        ],
      },
      tx
    );

    await tx.loan.update({ where: { id: loan.id }, data: { disbursementJournalEntryId: je.id } });
    return { loanId: loan.id };
  });
}

export type RecordLoanPaymentInput = {
  installmentId: string;
  date: Date;
  paymentAccountId: string; // where the cash is paid from (bank/cash)
  createdById: string;
};

/**
 * Record an installment payment (manual — the accountant does this). Posts:
 *   Dr loan payable   (principal portion — liability down)
 *   Dr interest expense (interest portion, if any)
 *   Cr cash/bank      (total paid)
 * Marks the installment paid, and flips the loan to PAID_OFF once the last
 * installment clears.
 */
export async function recordLoanPayment(
  input: RecordLoanPaymentInput
): Promise<{ journalEntryId: string; loanPaidOff: boolean }> {
  return prisma.$transaction(async (tx) => {
    const inst = await tx.loanInstallment.findUnique({
      where: { id: input.installmentId },
      include: { loan: true },
    });
    if (!inst) throw new Error("Installment not found.");
    if (inst.status === "PAID") throw new Error("This installment is already paid.");

    const principal = Number(inst.principalDue);
    const interest = Number(inst.interestDue);
    const total = Number(inst.totalDue);

    const lines = [
      { accountId: inst.loan.loanAccountId, debit: principal, credit: 0 },
      ...(interest > 0 ? [{ accountId: inst.loan.interestAccountId, debit: interest, credit: 0 }] : []),
      { accountId: input.paymentAccountId, debit: 0, credit: total },
    ];

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PAYMENT,
        reference: inst.loan.reference ?? null,
        memo: `Loan payment ${inst.sequence} — ${inst.loan.lenderName}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    await tx.loanInstallment.update({
      where: { id: inst.id },
      data: {
        status: "PAID",
        paidAt: input.date,
        paidAmount: new Prisma.Decimal(total),
        paymentJournalEntryId: je.id,
      },
    });

    const remaining = await tx.loanInstallment.count({
      where: { loanId: inst.loanId, status: { not: "PAID" } },
    });
    const loanPaidOff = remaining === 0;
    if (loanPaidOff) {
      await tx.loan.update({ where: { id: inst.loanId }, data: { status: "PAID_OFF" } });
    }

    return { journalEntryId: je.id, loanPaidOff };
  });
}

// Default credit account for a write-off that is booked as income.
const OTHER_INCOME_CODE = "4920";

type LoanTx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

type LoanForRebuild = {
  id: string;
  interestMethod: LoanInterestMethod;
  frequency: LoanRepaymentFrequency;
};

/**
 * Replace a loan's unpaid (PENDING/OVERDUE) installments with a freshly
 * computed schedule for `newPrincipal` at `rate`, over the same number of
 * remaining periods, keeping the existing due dates' cadence and continuing
 * the sequence after the paid installments. Callers exclude BULLET loans.
 */
async function rebuildPendingInstallments(
  tx: LoanTx,
  loan: LoanForRebuild,
  pendingSorted: { dueDate: Date }[],
  newPrincipal: number,
  rate: number
) {
  const periodMonths = loan.frequency === "QUARTERLY" ? 3 : 1;
  const m = pendingSorted.length;
  const firstDueDate = pendingSorted[0]?.dueDate ?? new Date();

  const paid = await tx.loanInstallment.findMany({ where: { loanId: loan.id, status: "PAID" }, select: { sequence: true } });
  const maxPaidSeq = paid.reduce((x, i) => Math.max(x, i.sequence), 0);

  await tx.loanInstallment.deleteMany({ where: { loanId: loan.id, status: { not: "PAID" } } });
  if (newPrincipal <= 0 || m <= 0) return;

  const rows = buildSchedule({
    principal: newPrincipal,
    annualInterestRate: rate,
    interestMethod: loan.interestMethod,
    frequency: loan.frequency,
    termMonths: m * periodMonths,
    firstDueDate,
  });
  await tx.loanInstallment.createMany({
    data: rows.map((r, idx) => ({
      loanId: loan.id,
      sequence: maxPaidSeq + idx + 1,
      dueDate: r.dueDate,
      principalDue: new Prisma.Decimal(r.principalDue),
      interestDue: new Prisma.Decimal(r.interestDue),
      totalDue: new Prisma.Decimal(r.totalDue),
    })),
  });
}

async function resolveLoanAccountId(tx: LoanTx, code: string): Promise<string> {
  const a = await tx.account.findUnique({ where: { code }, select: { id: true } });
  if (!a) throw new Error(`Account ${code} not found — run the seed/migration.`);
  return a.id;
}

/**
 * Record an extra principal prepayment: Dr loan payable / Cr cash. The
 * remaining installments are recomputed on the lower balance (same number of
 * periods, so the installment amount drops). Use payoff for a full settlement.
 */
export async function recordLoanPrepayment(input: {
  loanId: string;
  date: Date;
  amount: number;
  paymentAccountId: string;
  createdById: string;
}): Promise<{ journalEntryId: string }> {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: input.loanId }, include: { installments: true } });
    if (!loan) throw new Error("Loan not found.");
    if (loan.status !== "ACTIVE") throw new Error("Only active loans can be prepaid.");
    if (loan.frequency === "BULLET") throw new Error("Bullet loans have a single payment — use early payoff instead.");

    const pending = loan.installments.filter((i) => i.status !== "PAID").sort((a, b) => a.sequence - b.sequence);
    const outstanding = round2(pending.reduce((s, i) => s + Number(i.principalDue), 0));
    const amount = round2(input.amount);
    if (amount <= 0) throw new Error("Prepayment must be greater than zero.");
    if (amount >= outstanding) throw new Error("Prepayment covers the whole balance — use early payoff instead.");
    if (!input.paymentAccountId) throw new Error("Choose the cash/bank account.");

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PREPAYMENT,
        reference: loan.reference ?? null,
        memo: `Loan prepayment — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: amount, credit: 0 },
          { accountId: input.paymentAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );

    await rebuildPendingInstallments(tx, loan, pending, round2(outstanding - amount), Number(loan.annualInterestRate));
    await tx.loanEvent.create({
      data: { loanId: loan.id, type: "PREPAYMENT", date: input.date, amount: new Prisma.Decimal(amount), journalEntryId: je.id, createdById: input.createdById },
    });
    return { journalEntryId: je.id };
  });
}

/**
 * Full early payoff. Settles the remaining principal (plus any extra interest /
 * penalty in `settlementAmount`) and closes the loan:
 *   Dr loan payable (outstanding) + Dr interest (settlement − outstanding) / Cr cash.
 */
export async function recordLoanPayoff(input: {
  loanId: string;
  date: Date;
  paymentAccountId: string;
  settlementAmount?: number | null;
  createdById: string;
}): Promise<{ journalEntryId: string }> {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: input.loanId }, include: { installments: true } });
    if (!loan) throw new Error("Loan not found.");
    if (loan.status !== "ACTIVE") throw new Error("Only active loans can be paid off.");
    if (!input.paymentAccountId) throw new Error("Choose the cash/bank account.");

    const pending = loan.installments.filter((i) => i.status !== "PAID");
    const outstanding = round2(pending.reduce((s, i) => s + Number(i.principalDue), 0));
    if (outstanding <= 0) throw new Error("This loan has no outstanding principal.");
    const settlement = input.settlementAmount != null ? round2(input.settlementAmount) : outstanding;
    if (settlement < outstanding) throw new Error("Settlement amount cannot be less than the outstanding principal.");
    const interest = round2(settlement - outstanding);

    const lines = [
      { accountId: loan.loanAccountId, debit: outstanding, credit: 0 },
      ...(interest > 0 ? [{ accountId: loan.interestAccountId, debit: interest, credit: 0 }] : []),
      { accountId: input.paymentAccountId, debit: 0, credit: settlement },
    ];
    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PAYOFF,
        reference: loan.reference ?? null,
        memo: `Loan early payoff — ${loan.lenderName}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    await tx.loanInstallment.updateMany({
      where: { loanId: loan.id, status: { not: "PAID" } },
      data: { status: "PAID", paidAt: input.date },
    });
    await tx.loan.update({ where: { id: loan.id }, data: { status: "PAID_OFF" } });
    await tx.loanEvent.create({
      data: { loanId: loan.id, type: "PAYOFF", date: input.date, amount: new Prisma.Decimal(settlement), journalEntryId: je.id, createdById: input.createdById },
    });
    return { journalEntryId: je.id };
  });
}

/**
 * Change a floating-rate loan's interest rate from a given date. Recomputes the
 * interest on the remaining installments at the new rate. No journal entry —
 * the change only affects future (unpaid) installments.
 */
export async function recordLoanRateChange(input: {
  loanId: string;
  date: Date;
  newAnnualRate: number; // fraction
  createdById: string;
}): Promise<{ ok: true }> {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: input.loanId }, include: { installments: true } });
    if (!loan) throw new Error("Loan not found.");
    if (loan.status !== "ACTIVE") throw new Error("Only active loans can be re-rated.");
    if (loan.frequency === "BULLET") throw new Error("Rate change is not supported for bullet loans.");
    const rate = input.newAnnualRate;
    if (rate < 0 || rate > 1) throw new Error("Enter the rate as a fraction (0.12 = 12%).");

    const pending = loan.installments.filter((i) => i.status !== "PAID").sort((a, b) => a.sequence - b.sequence);
    if (pending.length === 0) throw new Error("No remaining installments to re-rate.");
    const outstanding = round2(pending.reduce((s, i) => s + Number(i.principalDue), 0));

    await tx.loan.update({ where: { id: loan.id }, data: { annualInterestRate: new Prisma.Decimal(rate) } });
    await rebuildPendingInstallments(tx, loan, pending, outstanding, rate);
    await tx.loanEvent.create({
      data: { loanId: loan.id, type: "RATE_CHANGE", date: input.date, amount: new Prisma.Decimal(0), newRate: new Prisma.Decimal(rate), createdById: input.createdById },
    });
    return { ok: true };
  });
}

/**
 * Write off / forgive the remaining balance (e.g. shareholder loan). Derecognizes
 * the liability: Dr loan payable / Cr the chosen income or equity account.
 */
export async function recordLoanWriteOff(input: {
  loanId: string;
  date: Date;
  creditAccountId?: string | null;
  note?: string | null;
  createdById: string;
}): Promise<{ journalEntryId: string; amount: number }> {
  return prisma.$transaction(async (tx) => {
    const loan = await tx.loan.findUnique({ where: { id: input.loanId }, include: { installments: true } });
    if (!loan) throw new Error("Loan not found.");
    if (loan.status !== "ACTIVE") throw new Error("Only active loans can be written off.");

    const outstanding = round2(loan.installments.filter((i) => i.status !== "PAID").reduce((s, i) => s + Number(i.principalDue), 0));
    if (outstanding <= 0) throw new Error("This loan has no outstanding balance.");
    const creditAccountId = input.creditAccountId || (await resolveLoanAccountId(tx, OTHER_INCOME_CODE));

    const je = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_WRITE_OFF,
        reference: loan.reference ?? null,
        memo: `Loan write-off / forgiveness — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: outstanding, credit: 0 },
          { accountId: creditAccountId, debit: 0, credit: outstanding },
        ],
      },
      tx
    );

    await tx.loanInstallment.deleteMany({ where: { loanId: loan.id, status: { not: "PAID" } } });
    await tx.loan.update({ where: { id: loan.id }, data: { status: "WRITTEN_OFF" } });
    await tx.loanEvent.create({
      data: { loanId: loan.id, type: "WRITE_OFF", date: input.date, amount: new Prisma.Decimal(outstanding), note: input.note?.trim() || null, journalEntryId: je.id, createdById: input.createdById },
    });
    return { journalEntryId: je.id, amount: outstanding };
  });
}

export async function listLoans() {
  const loans = await prisma.loan.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      loanAccount: { select: { code: true, name: true } },
      installments: { select: { status: true, totalDue: true, principalDue: true, dueDate: true } },
    },
  });

  const now = new Date();
  return loans.map((l) => {
    const paid = l.installments.filter((i) => i.status === "PAID");
    const outstanding = l.installments
      .filter((i) => i.status !== "PAID")
      .reduce((s, i) => s + Number(i.principalDue), 0);
    const nextDue = l.installments
      .filter((i) => i.status !== "PAID")
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
    const overdueCount = l.installments.filter(
      (i) => i.status !== "PAID" && i.dueDate < now
    ).length;
    return {
      id: l.id,
      reference: l.reference,
      lenderName: l.lenderName,
      lenderType: l.lenderType,
      principal: Number(l.principal),
      annualInterestRate: Number(l.annualInterestRate),
      status: l.status,
      loanAccount: l.loanAccount,
      installmentCount: l.installments.length,
      paidCount: paid.length,
      outstandingPrincipal: round2(outstanding),
      nextDueDate: nextDue?.dueDate ?? null,
      overdueCount,
    };
  });
}

export async function getLoan(id: string) {
  return prisma.loan.findUnique({
    where: { id },
    include: {
      loanAccount: { select: { code: true, name: true } },
      disbursementAccount: { select: { code: true, name: true } },
      interestAccount: { select: { code: true, name: true } },
      installments: { orderBy: { sequence: "asc" } },
      events: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
    },
  });
}
