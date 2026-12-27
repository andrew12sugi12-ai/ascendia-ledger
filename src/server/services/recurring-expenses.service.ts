import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma";
import { dueDay, openMonths } from "@/lib/recurring";
import { businessDay, reportToday } from "@/lib/report-dates";
import type { ExpenseInput, RecurringExpenseInput } from "@/lib/validation/expense";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";
import { recordExpense } from "@/server/services/expenses.service";
import { lockRow } from "@/server/services/locks";

type Tx = Prisma.TransactionClient;

const toMonth = (date: Date) => businessDay(date).slice(0, 7);
const fromMonth = (month: string) => new Date(`${month}-01T00:00:00.000Z`);
const thisMonth = () => reportToday().slice(0, 7);

const WITH_MONTHS = { months: { select: { month: true } } } satisfies Prisma.RecurringExpenseInclude;

const waiting = (e: { startMonth: Date; months: { month: Date }[]; isActive: boolean }) =>
  e.isActive
    ? openMonths(toMonth(e.startMonth), e.months.map((m) => toMonth(m.month)), reportToday())
    : [];

export async function listRecurringExpenses() {
  const rows = await prisma.recurringExpense.findMany({
    orderBy: [{ isActive: "desc" }, { dayOfMonth: "asc" }, { description: "asc" }],
    include: { account: { select: { code: true, name: true } }, ...WITH_MONTHS },
  });
  return rows.map((e) => ({
    id: e.id,
    description: e.description,
    // The form offers every category but HPP.
    category: e.category as ExpenseInput["category"],
    amount: Number(e.amount),
    accountId: e.accountId,
    account: `${e.account.code} — ${e.account.name}`,
    dayOfMonth: e.dayOfMonth,
    firstDate: new Date(dueDay(toMonth(e.startMonth), e.dayOfMonth)),
    isActive: e.isActive,
    open: waiting(e),
  }));
}

/** What has to be recorded, up to the end of this month. The earliest goes first. */
export async function listOpenExpenses() {
  const today = reportToday();
  return (await listRecurringExpenses())
    .flatMap((e) =>
      e.open.map((month) => {
        const due = dueDay(month, e.dayOfMonth);
        return { ...e, key: `${e.id}-${month}`, month, due: new Date(due), isDue: due <= today };
      })
    )
    .sort((a, b) => a.due.getTime() - b.due.getTime());
}

const data = (input: RecurringExpenseInput) => ({
  description: input.description,
  category: input.category,
  amount: input.amount,
  accountId: input.paidFromAccountId,
  dayOfMonth: Number(businessDay(input.firstDate).slice(8)),
  startMonth: fromMonth(toMonth(input.firstDate)),
});

export async function createRecurringExpense(input: RecurringExpenseInput, userId: string) {
  await prisma.recurringExpense.create({ data: { ...data(input), createdById: userId } });
}

async function lockExpense(tx: Tx, id: string) {
  await lockRow(tx, "RecurringExpense", id);
  return tx.recurringExpense.findUniqueOrThrow({ where: { id }, include: WITH_MONTHS });
}

export async function updateRecurringExpense(
  id: string,
  input: RecurringExpenseInput,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    const before = await lockExpense(tx, id);
    const next = data(input);
    // The 31st shows as the 28th when it started in February; keep the 31st.
    if (businessDay(input.firstDate) === dueDay(toMonth(before.startMonth), before.dayOfMonth)) {
      next.dayOfMonth = before.dayOfMonth;
    }
    await tx.recurringExpense.update({ where: { id }, data: next });
    await logAudit(
      "UPDATE_RECURRING_EXPENSE",
      {
        before: { description: before.description, amount: before.amount },
        after: { description: next.description, amount: next.amount },
      },
      userId,
      tx
    );
  });
}

/** Stop it, or start it again from this month: the months in between stay out. */
export async function setRecurringExpenseActive(id: string, isActive: boolean, userId: string) {
  return prisma.$transaction(async (tx) => {
    const before = await lockExpense(tx, id);
    if (before.isActive === isActive) return;
    const restartFrom = isActive && toMonth(before.startMonth) < thisMonth();
    await tx.recurringExpense.update({
      where: { id },
      data: { isActive, startMonth: restartFrom ? fromMonth(thisMonth()) : undefined },
    });
    await logAudit(
      isActive ? "RESUME_RECURRING_EXPENSE" : "STOP_RECURRING_EXPENSE",
      { description: before.description },
      userId,
      tx
    );
  });
}

/** What was recorded with it stays in the books. */
export async function deleteRecurringExpense(id: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const { description, amount } = await lockExpense(tx, id);
    await tx.recurringExpense.delete({ where: { id } });
    await logAudit("DELETE_RECURRING_EXPENSE", { description, amount }, userId, tx);
  });
}

/** Claim a month, so that two people can't record the same one. */
async function claimMonth(tx: Tx, id: string, month: string) {
  const expense = await lockExpense(tx, id);
  if (!waiting(expense).includes(month)) {
    throw new UserError(
      "This month was already recorded or skipped. Reload the page.",
      "Bulan ini sudah dicatat atau dilewati. Muat ulang halaman."
    );
  }
}

export async function recordRecurringExpense(
  id: string,
  month: string,
  input: ExpenseInput,
  userId: string
) {
  return prisma.$transaction(async (tx) => {
    await claimMonth(tx, id, month);
    const entry = await recordExpense({ ...input, createdById: userId }, tx);
    await tx.recurringExpenseMonth.create({
      data: {
        recurringExpenseId: id,
        month: fromMonth(month),
        journalEntryId: entry.id,
        createdById: userId,
      },
    });
  });
}

export async function skipRecurringExpense(id: string, month: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    await claimMonth(tx, id, month);
    await tx.recurringExpenseMonth.create({
      data: { recurringExpenseId: id, month: fromMonth(month), createdById: userId },
    });
  });
}
