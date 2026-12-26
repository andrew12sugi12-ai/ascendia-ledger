import { prisma } from "@/lib/prisma";
import { JournalSourceType, Prisma } from "@/generated/prisma";
import { createJournalEntry } from "@/server/services/journal.service";

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

// GL accounts payroll posts to.
const SALARY_EXPENSE_CODE = "6020"; // Biaya Gaji Karyawan
const BPJS_PAYABLE_CODE = "2250";
const PPH21_PAYABLE_CODE = "2260";
const OTHER_PAYABLE_CODE = "2270";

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

export async function getEmployee(id: string) {
  return prisma.employee.findUnique({ where: { id } });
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

function netOf(i: PayrollItemInput) {
  return round2(
    i.grossSalary + i.allowances + i.bonus - i.deductionBpjs - i.deductionPph21 - i.deductionOther
  );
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
  if (existing) throw new Error("A payroll run for this month already exists.");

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

/** Replace a draft run's item amounts (recomputes net). */
export async function updatePayrollRunItems(runId: string, items: PayrollItemInput[]) {
  const run = await prisma.payrollRun.findUnique({ where: { id: runId } });
  if (!run) throw new Error("Payroll run not found.");
  if (run.status !== "DRAFT") throw new Error("A posted payroll run cannot be edited.");

  await prisma.$transaction(async (tx) => {
    await tx.payrollItem.deleteMany({ where: { payrollRunId: runId } });
    for (const i of items) {
      await tx.payrollItem.create({
        data: {
          payrollRunId: runId,
          employeeId: i.employeeId ?? null,
          employeeName: i.employeeName.trim(),
          position: i.position?.trim() || null,
          grossSalary: new Prisma.Decimal(round2(i.grossSalary)),
          allowances: new Prisma.Decimal(round2(i.allowances)),
          bonus: new Prisma.Decimal(round2(i.bonus)),
          deductionBpjs: new Prisma.Decimal(round2(i.deductionBpjs)),
          deductionPph21: new Prisma.Decimal(round2(i.deductionPph21)),
          deductionOther: new Prisma.Decimal(round2(i.deductionOther)),
          netPay: new Prisma.Decimal(netOf(i)),
        },
      });
    }
  });
}

/**
 * Post a draft run: Dr salary expense (gross+allowances) / Cr cash (net) +
 * Cr the deduction payables (BPJS, PPh 21, other). Locks the run.
 */
export async function postPayrollRun(input: {
  runId: string;
  cashAccountId: string;
  createdById: string;
}): Promise<{ journalEntryId: string }> {
  const run = await prisma.payrollRun.findUnique({
    where: { id: input.runId },
    include: { items: true },
  });
  if (!run) throw new Error("Payroll run not found.");
  if (run.status !== "DRAFT") throw new Error("This payroll run is already posted.");
  if (run.items.length === 0) throw new Error("Add at least one employee before posting.");

  const totalEarnings = round2(
    run.items.reduce((s, i) => s + Number(i.grossSalary) + Number(i.allowances) + Number(i.bonus), 0)
  );
  const totalBpjs = round2(run.items.reduce((s, i) => s + Number(i.deductionBpjs), 0));
  const totalPph21 = round2(run.items.reduce((s, i) => s + Number(i.deductionPph21), 0));
  const totalOther = round2(run.items.reduce((s, i) => s + Number(i.deductionOther), 0));
  const totalNet = round2(run.items.reduce((s, i) => s + Number(i.netPay), 0));
  if (totalEarnings <= 0) throw new Error("Total payroll earnings must be greater than zero.");

  const codes = [SALARY_EXPENSE_CODE, BPJS_PAYABLE_CODE, PPH21_PAYABLE_CODE, OTHER_PAYABLE_CODE];
  const accounts = await prisma.account.findMany({ where: { code: { in: codes } } });
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  const salary = byCode.get(SALARY_EXPENSE_CODE);
  const bpjs = byCode.get(BPJS_PAYABLE_CODE);
  const pph21 = byCode.get(PPH21_PAYABLE_CODE);
  const other = byCode.get(OTHER_PAYABLE_CODE);
  if (!salary || !bpjs || !pph21 || !other) {
    throw new Error("Payroll GL accounts are missing (6020/2250/2260/2270).");
  }

  const monthLabel = `${String(run.periodMonth).padStart(2, "0")}/${run.periodYear}`;

  return prisma.$transaction(async (tx) => {
    const lines = [
      { accountId: salary.id, debit: totalEarnings, credit: 0 },
      { accountId: input.cashAccountId, debit: 0, credit: totalNet },
      ...(totalBpjs > 0 ? [{ accountId: bpjs.id, debit: 0, credit: totalBpjs }] : []),
      ...(totalPph21 > 0 ? [{ accountId: pph21.id, debit: 0, credit: totalPph21 }] : []),
      ...(totalOther > 0 ? [{ accountId: other.id, debit: 0, credit: totalOther }] : []),
    ];

    const je = await createJournalEntry(
      {
        date: run.payDate,
        sourceType: JournalSourceType.PAYROLL,
        reference: run.reference ?? null,
        memo: `Payroll ${monthLabel}`,
        createdById: input.createdById,
        lines,
      },
      tx
    );

    await tx.payrollRun.update({
      where: { id: run.id },
      data: { status: "POSTED", cashAccountId: input.cashAccountId, journalEntryId: je.id, postedAt: new Date() },
    });

    return { journalEntryId: je.id };
  });
}
