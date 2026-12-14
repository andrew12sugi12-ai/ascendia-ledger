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
    },
  });
}
