import { prisma } from "@/lib/prisma";
import {
  JournalSourceType,
  type LoanEventType,
  type LoanInterestMethod,
  type LoanLenderType,
  type LoanRateType,
  type LoanRepaymentFrequency,
  type Prisma,
} from "@/generated/prisma";
import { isPastDue } from "@/lib/due";
import { buildSchedule, round2 } from "@/lib/loan-schedule";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";

type Tx = Prisma.TransactionClient;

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
  const schedule = buildSchedule({ ...input, principal });

  return prisma.$transaction(async (tx) => {
    const entry = await createJournalEntry(
      {
        date: input.startDate,
        sourceType: JournalSourceType.LOAN_DISBURSEMENT,
        reference: input.reference,
        memo: `Loan drawdown — ${input.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: input.disbursementAccountId, debit: principal, credit: 0 },
          { accountId: input.loanAccountId, debit: 0, credit: principal },
        ],
      },
      tx
    );
    const loan = await tx.loan.create({
      data: {
        reference: input.reference || null,
        lenderName: input.lenderName,
        lenderType: input.lenderType,
        principal,
        annualInterestRate: input.annualInterestRate,
        rateType: input.rateType,
        interestMethod: input.interestMethod,
        frequency: input.frequency,
        termMonths: input.termMonths,
        startDate: input.startDate,
        firstDueDate: input.firstDueDate,
        loanAccountId: input.loanAccountId,
        disbursementAccountId: input.disbursementAccountId,
        interestAccountId: input.interestAccountId,
        notes: input.notes || null,
        createdById: input.createdById,
        disbursementJournalEntryId: entry.id,
        installments: { create: schedule },
      },
    });
    return { loanId: loan.id };
  });
}

/** Claim a loan that is still running, with what is left to repay. */
async function lockActiveLoan(tx: Tx, loanId: string) {
  await lockRow(tx, "Loan", loanId);
  const loan = await tx.loan.findUniqueOrThrow({
    where: { id: loanId },
    include: { installments: { orderBy: { sequence: "asc" } } },
  });
  if (loan.status !== "ACTIVE") {
    throw new UserError(
      "This loan is already closed. Reload the page.",
      "Pinjaman ini sudah ditutup. Muat ulang halaman."
    );
  }
  const pending = loan.installments.filter((i) => i.status !== "PAID");
  const outstanding = round2(pending.reduce((s, i) => s + Number(i.principalDue), 0));
  return { loan, pending, outstanding };
}

type ActiveLoan = Awaited<ReturnType<typeof lockActiveLoan>>;

/**
 * Record an installment payment (manual — the accountant does this). Posts:
 *   Dr loan payable   (principal portion — liability down)
 *   Dr interest expense (interest portion, if any)
 *   Cr cash/bank      (total paid)
 * Marks the installment paid, and flips the loan to PAID_OFF once the last
 * installment clears.
 */
export async function recordLoanPayment(input: {
  installmentId: string;
  date: Date;
  paymentAccountId: string; // where the cash is paid from (bank/cash)
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const { loanId } = await tx.loanInstallment.findUniqueOrThrow({
      where: { id: input.installmentId },
      select: { loanId: true },
    });
    const { loan, pending } = await lockActiveLoan(tx, loanId);
    const installment = pending.find((i) => i.id === input.installmentId);
    if (!installment) {
      throw new UserError(
        "This installment is already paid. Reload the page.",
        "Angsuran ini sudah dibayar. Muat ulang halaman."
      );
    }
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PAYMENT,
        reference: loan.reference,
        memo: `Loan payment ${installment.sequence} — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: Number(installment.principalDue), credit: 0 },
          { accountId: loan.interestAccountId, debit: Number(installment.interestDue), credit: 0 },
          { accountId: input.paymentAccountId, debit: 0, credit: Number(installment.totalDue) },
        ],
      },
      tx
    );
    await tx.loanInstallment.update({
      where: { id: installment.id },
      data: {
        status: "PAID",
        paidAt: input.date,
        paidAmount: installment.totalDue,
        paymentJournalEntryId: entry.id,
      },
    });
    if (pending.length === 1) {
      await tx.loan.update({ where: { id: loan.id }, data: { status: "PAID_OFF" } });
    }
  });
}

/**
 * Record what happened to a loan. The schedule as it was goes into the audit log,
 * which is what makes the step undoable (see `undoLastLoanStep`).
 */
async function recordLoanEvent(
  tx: Tx,
  { loan, pending }: ActiveLoan,
  event: {
    type: LoanEventType;
    date: Date;
    amount: number;
    newRate?: number;
    note?: string | null;
    journalEntryId?: string;
  },
  userId: string
) {
  const { id: eventId } = await tx.loanEvent.create({
    data: { loanId: loan.id, createdById: userId, ...event },
  });
  await logAudit(
    `LOAN_${event.type}`,
    {
      eventId,
      loanId: loan.id,
      lender: loan.lenderName,
      amount: event.amount,
      newRate: event.newRate,
      before: {
        annualInterestRate: Number(loan.annualInterestRate),
        installments: pending.map((i) => ({
          id: i.id,
          sequence: i.sequence,
          dueDate: i.dueDate,
          principalDue: Number(i.principalDue),
          interestDue: Number(i.interestDue),
          totalDue: Number(i.totalDue),
        })),
      },
    },
    userId,
    tx
  );
}

/**
 * Replace a loan's unpaid installments with a freshly computed schedule for
 * `newPrincipal` at `rate`, over the same number of remaining periods, keeping the
 * existing due dates' cadence and continuing the sequence after the paid
 * installments. Callers exclude BULLET loans.
 */
async function rebuildPendingInstallments(
  tx: Tx,
  { loan, pending }: ActiveLoan,
  newPrincipal: number,
  rate: number
) {
  const periodMonths = loan.frequency === "QUARTERLY" ? 3 : 1;
  const lastPaid = Math.max(
    0,
    ...loan.installments.filter((i) => i.status === "PAID").map((i) => i.sequence)
  );
  const rows = buildSchedule({
    principal: newPrincipal,
    annualInterestRate: rate,
    interestMethod: loan.interestMethod,
    frequency: loan.frequency,
    termMonths: pending.length * periodMonths,
    firstDueDate: pending[0].dueDate,
  });
  await tx.loanInstallment.deleteMany({ where: { loanId: loan.id, status: { not: "PAID" } } });
  await tx.loanInstallment.createMany({
    data: rows.map((row, i) => ({ ...row, loanId: loan.id, sequence: lastPaid + i + 1 })),
  });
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
}) {
  return prisma.$transaction(async (tx) => {
    const active = await lockActiveLoan(tx, input.loanId);
    const { loan, outstanding } = active;
    const amount = round2(input.amount);
    if (loan.frequency === "BULLET" || amount >= outstanding) {
      throw new UserError(
        'This would settle the whole loan. Use "Pay off" instead.',
        'Ini berarti melunasi seluruh pinjaman. Pakai "Lunasi penuh".'
      );
    }
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PREPAYMENT,
        reference: loan.reference,
        memo: `Loan prepayment — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: amount, credit: 0 },
          { accountId: input.paymentAccountId, debit: 0, credit: amount },
        ],
      },
      tx
    );
    await rebuildPendingInstallments(
      tx,
      active,
      round2(outstanding - amount),
      Number(loan.annualInterestRate)
    );
    await recordLoanEvent(
      tx,
      active,
      { type: "PREPAYMENT", date: input.date, amount, journalEntryId: entry.id },
      input.createdById
    );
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
}) {
  return prisma.$transaction(async (tx) => {
    const active = await lockActiveLoan(tx, input.loanId);
    const { loan, pending, outstanding } = active;
    const settlement =
      input.settlementAmount != null ? round2(input.settlementAmount) : outstanding;
    if (settlement < outstanding) {
      throw new UserError(
        `The settlement can't be less than the principal still owed (${outstanding}).`,
        `Jumlah pelunasan tidak boleh kurang dari sisa pokok (${outstanding}).`
      );
    }
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_PAYOFF,
        reference: loan.reference,
        memo: `Loan early payoff — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: outstanding, credit: 0 },
          { accountId: loan.interestAccountId, debit: round2(settlement - outstanding), credit: 0 },
          { accountId: input.paymentAccountId, debit: 0, credit: settlement },
        ],
      },
      tx
    );
    await tx.loanInstallment.updateMany({
      where: { id: { in: pending.map((i) => i.id) } },
      data: { status: "PAID", paidAt: input.date },
    });
    await tx.loan.update({ where: { id: loan.id }, data: { status: "PAID_OFF" } });
    await recordLoanEvent(
      tx,
      active,
      { type: "PAYOFF", date: input.date, amount: settlement, journalEntryId: entry.id },
      input.createdById
    );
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
}) {
  return prisma.$transaction(async (tx) => {
    const active = await lockActiveLoan(tx, input.loanId);
    const { loan, outstanding } = active;
    if (loan.frequency === "BULLET") {
      throw new UserError(
        "A loan with a single payment at the end can't change its rate.",
        "Pinjaman yang dibayar sekali di akhir tidak bisa ganti bunga."
      );
    }
    await tx.loan.update({
      where: { id: loan.id },
      data: { annualInterestRate: input.newAnnualRate },
    });
    await rebuildPendingInstallments(tx, active, outstanding, input.newAnnualRate);
    await recordLoanEvent(
      tx,
      active,
      { type: "RATE_CHANGE", date: input.date, amount: 0, newRate: input.newAnnualRate },
      input.createdById
    );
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
}) {
  return prisma.$transaction(async (tx) => {
    const active = await lockActiveLoan(tx, input.loanId);
    const { loan, outstanding } = active;
    const account = await postingAccounts(tx);
    const entry = await createJournalEntry(
      {
        date: input.date,
        sourceType: JournalSourceType.LOAN_WRITE_OFF,
        reference: loan.reference,
        memo: `Loan write-off / forgiveness — ${loan.lenderName}`,
        createdById: input.createdById,
        lines: [
          { accountId: loan.loanAccountId, debit: outstanding, credit: 0 },
          {
            accountId: input.creditAccountId || account("otherIncome"),
            debit: 0,
            credit: outstanding,
          },
        ],
      },
      tx
    );
    await tx.loanInstallment.deleteMany({ where: { loanId: loan.id, status: { not: "PAID" } } });
    await tx.loan.update({ where: { id: loan.id }, data: { status: "WRITTEN_OFF" } });
    await recordLoanEvent(
      tx,
      active,
      {
        type: "WRITE_OFF",
        date: input.date,
        amount: outstanding,
        note: input.note?.trim() || null,
        journalEntryId: entry.id,
      },
      input.createdById
    );
  });
}

const LOAN_HISTORY = {
  installments: {
    orderBy: { sequence: "asc" },
    include: { paymentJournalEntry: { select: { createdAt: true } } },
  },
  events: { orderBy: { createdAt: "asc" } },
} satisfies Prisma.LoanInclude;

type LoanWithHistory = Prisma.LoanGetPayload<{ include: typeof LOAN_HISTORY }>;

/**
 * The step that was recorded last. It is the only one that can be undone: every
 * later step was worked out from the schedule it left behind.
 */
export function lastLoanStep(loan: Pick<LoanWithHistory, "installments" | "events">) {
  const event = loan.events.at(-1);
  const payment = loan.installments
    .flatMap((i) => (i.paymentJournalEntry ? [{ ...i, at: i.paymentJournalEntry.createdAt }] : []))
    .sort((a, b) => a.at.getTime() - b.at.getTime())
    .at(-1);
  if (event && (!payment || event.createdAt >= payment.at)) return { type: event.type, event };
  if (payment) return { type: "PAYMENT" as const, payment };
  return null;
}

/** Undo the last thing recorded on a loan, or delete a loan nothing happened to. */
export async function undoLastLoanStep(loanId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await lockRow(tx, "Loan", loanId);
    const loan = await tx.loan.findUniqueOrThrow({
      where: { id: loanId },
      include: LOAN_HISTORY,
    });
    const step = lastLoanStep(loan);
    const paid = loan.installments.some((i) => i.status === "PAID");
    if (!step && paid) {
      throw new UserError(
        "The payments of this loan are no longer linked to the journal, so they can't be undone here.",
        "Pembayaran pinjaman ini sudah tidak terhubung ke jurnal, jadi tidak bisa dibatalkan di sini."
      );
    }

    const entryId = !step
      ? loan.disbursementJournalEntryId
      : step.type === "PAYMENT"
        ? step.payment.paymentJournalEntryId
        : step.event.journalEntryId;
    if (entryId) {
      const entry = await tx.journalEntry.findUniqueOrThrow({ where: { id: entryId } });
      await assertPeriodOpen(entry.date, userId, tx);
      await tx.journalEntry.delete({ where: { id: entryId } });
    }

    if (!step) {
      await tx.loan.delete({ where: { id: loanId } });
    } else if (step.type === "PAYMENT") {
      await tx.loanInstallment.update({
        where: { id: step.payment.id },
        data: { status: "PENDING", paidAt: null, paidAmount: null, paymentJournalEntryId: null },
      });
      await tx.loan.update({ where: { id: loanId }, data: { status: "ACTIVE" } });
    } else {
      const log = await tx.auditLog.findFirst({
        where: { action: `LOAN_${step.type}`, detail: { contains: step.event.id } },
      });
      if (!log) {
        throw new UserError(
          "This was recorded before undo existed, so it can't be undone automatically.",
          "Ini dicatat sebelum ada fitur pembatalan, jadi tidak bisa dibatalkan otomatis."
        );
      }
      const { before } = JSON.parse(log.detail) as {
        before: {
          annualInterestRate: number;
          installments: Omit<Prisma.LoanInstallmentCreateManyInput, "loanId">[];
        };
      };
      await tx.loanInstallment.deleteMany({
        where: {
          loanId,
          OR: [{ status: { not: "PAID" } }, { id: { in: before.installments.map((i) => i.id!) } }],
        },
      });
      await tx.loanInstallment.createMany({
        data: before.installments.map((i) => ({ ...i, loanId })),
      });
      await tx.loan.update({
        where: { id: loanId },
        data: { status: "ACTIVE", annualInterestRate: before.annualInterestRate },
      });
      await tx.loanEvent.delete({ where: { id: step.event.id } });
    }
    await logAudit(
      step ? "UNDO_LOAN_STEP" : "DELETE_LOAN",
      { loanId, lender: loan.lenderName, step: step?.type, principal: Number(loan.principal) },
      userId,
      tx
    );
    return { deleted: !step };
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

  return loans.map((l) => {
    const paid = l.installments.filter((i) => i.status === "PAID");
    const outstanding = l.installments
      .filter((i) => i.status !== "PAID")
      .reduce((s, i) => s + Number(i.principalDue), 0);
    const nextDue = l.installments
      .filter((i) => i.status !== "PAID")
      .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime())[0];
    const overdueCount = l.installments.filter(
      (i) => i.status !== "PAID" && isPastDue(i.dueDate)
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
      ...LOAN_HISTORY,
    },
  });
}
