"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { expenseSchema, type ExpenseInput } from "@/lib/validation/expense";
import { recordExpense } from "@/server/services/expenses.service";
import { deleteJournalEntry } from "@/server/services/deletions.service";
import { assertPeriodOpen } from "@/server/services/period.service";

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Not authenticated");
  return session.user;
}

// The accountant (bookkeeper) and admin may fix expense mistakes. Bookkeepers
// are held to open periods; admins may override a locked period.
async function requireAccountingStaff() {
  const user = await requireUser();
  if (user.role !== "ADMIN" && user.role !== "BOOKKEEPER") {
    throw new Error("Not authorized");
  }
  return user;
}

export async function recordExpenseAction(input: ExpenseInput) {
  const user = await requireUser();
  const parsed = expenseSchema.parse(input);
  await recordExpense({ ...parsed, createdById: user.id });
  revalidatePath("/expenses");
  revalidatePath("/journal-entries");
  revalidatePath("/dashboard");
}

// Delete a recorded expense (its journal entry). Admin or bookkeeper. Throws on
// failure so ConfirmDeleteButton surfaces the reason as a toast.
export async function deleteExpenseAction(id: string): Promise<void> {
  const user = await requireAccountingStaff();
  const entry = await prisma.journalEntry.findUnique({
    where: { id },
    select: { sourceType: true, date: true },
  });
  if (!entry) throw new Error("Expense not found");
  if (entry.sourceType !== "EXPENSE") throw new Error("This is not an expense entry.");
  // An expense posted from an approved Pengajuan Biaya is owned by that request;
  // don't orphan it here.
  const fromRequest = await prisma.expenseRequest.findFirst({
    where: { journalEntryId: id },
    select: { id: true },
  });
  if (fromRequest) {
    throw new Error("This expense came from an approved request — adjust it from Approvals.");
  }
  // Bookkeepers can only delete within an open period; admins may override.
  if (user.role !== "ADMIN") await assertPeriodOpen(entry.date, user.id);
  await deleteJournalEntry(id, user.id);
  revalidatePath("/expenses");
  revalidatePath("/journal-entries");
  revalidatePath("/dashboard");
}
