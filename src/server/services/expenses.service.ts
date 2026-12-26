import { prisma } from "@/lib/prisma";
import { JournalSourceType, type Prisma } from "@/generated/prisma";
import type { ExpenseInput } from "@/lib/validation/expense";
import { UserError } from "@/server/errors";
import { reopenClaimTx } from "@/server/services/expense-requests.service";
import {
  createJournalEntry,
  deleteFreeEntryTx,
  getEntryForChangeTx,
  getJournalOrigin,
} from "@/server/services/journal.service";
import { postingAccounts, type PostingAccount } from "@/server/services/posting-accounts";

type DbClient = typeof prisma | Prisma.TransactionClient;

// Each quick-expense category posts to a catch-all account, so day-to-day
// entries never require creating new accounts. Specific accounts can still be
// used via manual journal entries.
const CATEGORY_ACCOUNTS: Record<ExpenseInput["category"], PostingAccount> = {
  OPERATIONAL: "expenseOperational",
  FIXED: "expenseFixed",
  SALES: "expenseSales",
  OTHER: "expenseOther",
};

export async function recordExpense(
  input: ExpenseInput & { createdById: string },
  db: DbClient = prisma
) {
  const account = await postingAccounts(db);
  return createJournalEntry(
    {
      date: input.date,
      memo: input.description,
      sourceType: JournalSourceType.EXPENSE,
      createdById: input.createdById,
      lines: [
        { accountId: account(CATEGORY_ACCOUNTS[input.category]), debit: input.amount, credit: 0 },
        { accountId: input.paidFromAccountId, debit: 0, credit: input.amount },
      ],
    },
    db
  );
}

/**
 * Remove an expense. One that came from an approved claim sends the claim back to
 * the approval queue: the money was asked for, so somebody has to decide again.
 */
export async function deleteExpense(entryId: string, userId: string) {
  return prisma.$transaction(async (tx) => {
    const entry = await getEntryForChangeTx(tx, entryId);
    if (entry.sourceType !== JournalSourceType.EXPENSE) {
      throw new UserError("This is not an expense.", "Ini bukan catatan biaya.");
    }
    const origin = await getJournalOrigin(entry, tx);
    if (origin.kind === "claim") await reopenClaimTx(tx, origin.id, userId);
    await deleteFreeEntryTx(tx, entry, userId);
  });
}

export type ExpenseRow = {
  id: string;
  date: Date;
  description: string;
  category: string;
  paidFrom: string;
  amount: number;
  createdBy: string;
  /** It came from an approved expense claim. */
  fromClaim: boolean;
};

export async function listExpenses(start: Date, end: Date): Promise<ExpenseRow[]> {
  const entries = await prisma.journalEntry.findMany({
    where: {
      sourceType: JournalSourceType.EXPENSE,
      date: { gte: start, lte: end },
    },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    include: { lines: { include: { account: true } }, createdBy: true },
  });

  const claims = await prisma.expenseRequest.findMany({
    where: { journalEntryId: { in: entries.map((e) => e.id) } },
    select: { journalEntryId: true },
  });
  const claimed = new Set(claims.map((c) => c.journalEntryId));

  return entries.map((entry) => {
    const debitLine = entry.lines.find((l) => Number(l.debit) > 0);
    const creditLine = entry.lines.find((l) => Number(l.credit) > 0);
    return {
      id: entry.id,
      date: entry.date,
      description: entry.memo ?? "",
      category: debitLine?.account.expenseCategory ?? "OTHER",
      paidFrom: creditLine ? `${creditLine.account.code} — ${creditLine.account.name}` : "",
      amount: Number(debitLine?.debit ?? 0),
      createdBy: entry.createdBy.name,
      fromClaim: claimed.has(entry.id),
    };
  });
}
