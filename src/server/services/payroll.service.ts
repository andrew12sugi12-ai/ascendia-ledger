import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { round2 } from "@/lib/loan-schedule";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { createJournalEntry } from "@/server/services/journal.service";
import { lockRow } from "@/server/services/locks";
import { assertPeriodOpen } from "@/server/services/period.service";
import { postingAccounts } from "@/server/services/posting-accounts";

type Tx = Prisma.TransactionClient;

// ---------- Employees ----------

export type EmployeeInput = {
  name: string;
  position?: string | null;
  baseSalary: number;
  active: boolean;
  npwp?: string | null;
  notes?: string | null;
};

export async function listEmployees(includeInactive = false) {
  return prisma.employee.findMany({
    where: includeInactive ? {} : { active: true },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
}

export async function createEmployee(input: EmployeeInput, createdById: string) {
  return prisma.employee.create({
    data: {
      name: input.name.trim(),
      position: input.position?.trim() || null,
      baseSalary: new Prisma.Decimal(round2(input.baseSalary)),
      active: input.active,
      npwp: input.npwp?.trim() || null,
      notes: input.notes?.trim() || null,
      createdById,
    },
  });
}

export async function updateEmployee(id: string, input: EmployeeInput) {
  return prisma.employee.update({
    where: { id },
    data: {
      name: input.name.trim(),
      position: input.position?.trim() || null,
      baseSalary: new Prisma.Decimal(round2(input.baseSalary)),
      active: input.active,
      npwp: input.npwp?.trim() || null,
      notes: input.notes?.trim() || null,
    },
  });
}

// ---------- Payroll runs ----------

export type PayrollItemInput = {
  employeeId?: string | null;
  employeeName: string;
  position?: string | null;
  grossSalary: number;
  allowances: number;
  bonus: number;
  deductionBpjs: number;
  deductionPph21: number;
  deductionOther: number;
};

/** Take-home pay. Nobody can pay to work: the deductions fit inside the pay. */
function netOf(i: PayrollItemInput) {
  const net = round2(
    i.grossSalary + i.allowances + i.bonus - i.deductionBpjs - i.deductionPph21 - i.deductionOther
  );
  if (net < 0) {
    throw new UserError(
      `The deductions of ${i.employeeName} are higher than the pay. Lower the deductions.`,
      `Potongan ${i.employeeName} lebih besar dari gajinya. Kurangi potongannya.`
    );
  }
  return net;
}

async function lockRun(tx: Tx, runId: string) {
  await lockRow(tx, "PayrollRun", runId);
  return tx.payrollRun.findUniqueOrThrow({ where: { id: runId }, include: { items: true } });
}

/** Claim a payroll that is still a draft. */
async function lockDraftRun(tx: Tx, runId: string) {
  const run = await lockRun(tx, runId);
  if (run.status !== "DRAFT") {
    throw new UserError(
      "This payroll is already posted. Reload the page.",
      "Penggajian ini sudah diposting. Muat ulang halaman."
    );
  }
  return run;
}

export async function listPayrollRuns() {
  const runs = await prisma.payrollRun.findMany({
    orderBy: [{ periodYear: "desc" }, { periodMonth: "desc" }],
    include: { items: { select: { netPay: true, grossSalary: true, allowances: true, bonus: true } } },
  });
  return runs.map((r) => ({
    id: r.id,
    periodYear: r.periodYear,
    periodMonth: r.periodMonth,
    payDate: r.payDate,
    status: r.status,
    employeeCount: r.items.length,
    totalNet: round2(r.items.reduce((s, i) => s + Number(i.netPay), 0)),
    totalGross: round2(
      r.items.reduce((s, i) => s + Number(i.grossSalary) + Number(i.allowances) + Number(i.bonus), 0)
    ),
  }));
}

/** One employee's line on a run, with the run's period/pay info, for a payslip. */
export async function getPayslip(itemId: string) {
  return prisma.payrollItem.findUnique({
    where: { id: itemId },
    include: {
      payrollRun: { select: { periodYear: true, periodMonth: true, payDate: true, reference: true, status: true } },
      employee: { select: { npwp: true } },
    },
  });
}

export async function getPayrollRun(id: string) {
  return prisma.payrollRun.findUnique({
    where: { id },
    include: {
      items: { orderBy: { employeeName: "asc" } },
      cashAccount: { select: { code: true, name: true } },
    },
  });
}

/**
 * Open a draft payroll run for a month, pre-filled from the active employees
 * (gross = base salary, no deductions yet). One run per month.
 */
export async function createPayrollRun(input: {
  periodYear: number;
  periodMonth: number;
  payDate: Date;
  reference?: string | null;
  createdById: string;
}): Promise<{ runId: string }> {
  const existing = await prisma.payrollRun.findUnique({
    where: { periodYear_periodMonth: { periodYear: input.periodYear, periodMonth: input.periodMonth } },
  });
  if (existing) {
    throw new UserError(
      "There is already a payroll for this month.",
      "Penggajian untuk bulan ini sudah ada."
    );
  }

  const employees = await prisma.employee.findMany({ where: { active: true }, orderBy: { name: "asc" } });

  const run = await prisma.payrollRun.create({
    data: {
      periodYear: input.periodYear,
      periodMonth: input.periodMonth,
      payDate: input.payDate,
      reference: input.reference?.trim() || null,
      status: "DRAFT",
      createdById: input.createdById,
      items: {
        create: employees.map((e) => ({
          employeeId: e.id,
          employeeName: e.name,
          position: e.position,
          grossSalary: e.baseSalary,
          allowances: new Prisma.Decimal(0),
          bonus: new Prisma.Decimal(0),
          deductionBpjs: new Prisma.Decimal(0),
          deductionPph21: new Prisma.Decimal(0),
          deductionOther: new Prisma.Decimal(0),
          netPay: e.baseSalary,
        })),
      },
    },
  });
  return { runId: run.id };
}

async function replaceItems(tx: Tx, runId: string, items: PayrollItemInput[]) {
  await tx.payrollItem.deleteMany({ where: { payrollRunId: runId } });
  await tx.payrollItem.createMany({
    data: items.map((i) => ({
      payrollRunId: runId,
      employeeId: i.employeeId ?? null,
      employeeName: i.employeeName.trim(),
      position: i.position?.trim() || null,
      grossSalary: round2(i.grossSalary),
      allowances: round2(i.allowances),
      bonus: round2(i.bonus),
      deductionBpjs: round2(i.deductionBpjs),
      deductionPph21: round2(i.deductionPph21),
      deductionOther: round2(i.deductionOther),
      netPay: netOf(i),
    })),
  });
}

/** Save the figures of a draft. */
export async function updatePayrollRunItems(runId: string, items: PayrollItemInput[]) {
  await prisma.$transaction(async (tx) => {
    await lockDraftRun(tx, runId);
    await replaceItems(tx, runId, items);
  });
}

const periodLabel = (run: { periodYear: number; periodMonth: number }) =>
  `${String(run.periodMonth).padStart(2, "0")}/${run.periodYear}`;

/**
 * Save the figures as they are on the screen and post them: Dr salary expense
 * (everything earned) / Cr cash (take-home pay) + Cr the deduction payables
 * (BPJS, PPh 21, other).
 */
export async function postPayrollRun(input: {
  runId: string;
  items: PayrollItemInput[];
  cashAccountId: string;
  createdById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const run = await lockDraftRun(tx, input.runId);
    await replaceItems(tx, run.id, input.items);
    const total = (amount: (i: PayrollItemInput) => number) =>
      round2(input.items.reduce((sum, i) => sum + amount(i), 0));
    const earnings = total((i) => i.grossSalary + i.allowances + i.bonus);
    const bpjs = total((i) => i.deductionBpjs);
    const pph21 = total((i) => i.deductionPph21);
    const other = total((i) => i.deductionOther);
    if (earnings <= 0) {
      throw new UserError(
        "There is no pay in this payroll yet. Fill in at least one employee.",
        "Belum ada gaji di penggajian ini. Isi minimal satu karyawan."
      );
    }

    const account = await postingAccounts(tx);
    const entry = await createJournalEntry(
      {
        date: run.payDate,
        sourceType: JournalSourceType.PAYROLL,
        reference: run.reference,
        memo: `Payroll ${periodLabel(run)}`,
        createdById: input.createdById,
        lines: [
          { accountId: account("salaries"), debit: earnings, credit: 0 },
          {
            accountId: input.cashAccountId,
            debit: 0,
            credit: round2(earnings - bpjs - pph21 - other),
          },
          { accountId: account("bpjsPayable"), debit: 0, credit: bpjs },
          { accountId: account("pph21Payable"), debit: 0, credit: pph21 },
          { accountId: account("otherDeductionPayable"), debit: 0, credit: other },
        ],
      },
      tx
    );
    await tx.payrollRun.update({
      where: { id: run.id },
      data: {
        status: "POSTED",
        cashAccountId: input.cashAccountId,
        journalEntryId: entry.id,
        postedAt: new Date(),
      },
    });
  });
}

/** Undo the posting, so the figures can be corrected and posted again. */
export async function reopenPayrollRun(runId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const run = await lockRun(tx, runId);
    if (run.status !== "POSTED") {
      throw new UserError(
        "This payroll is not posted. Reload the page.",
        "Penggajian ini belum diposting. Muat ulang halaman."
      );
    }
    await assertPeriodOpen(run.payDate, userId, tx);
    await tx.payrollRun.update({
      where: { id: runId },
      data: { status: "DRAFT", journalEntryId: null, postedAt: null },
    });
    if (run.journalEntryId) await tx.journalEntry.delete({ where: { id: run.journalEntryId } });
    await logAudit("REOPEN_PAYROLL", { runId, period: periodLabel(run) }, userId, tx);
  });
}

export async function deletePayrollRun(runId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const run = await lockDraftRun(tx, runId);
    await tx.payrollRun.delete({ where: { id: runId } });
    await logAudit("DELETE_PAYROLL", { runId, period: periodLabel(run) }, userId, tx);
  });
}
