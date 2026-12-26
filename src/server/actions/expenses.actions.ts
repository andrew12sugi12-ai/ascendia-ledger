"use server";

import { expenseSchema, type ExpenseInput } from "@/lib/validation/expense";
import { mutate, requireAccounting } from "@/server/action";
import { deleteExpense, recordExpense } from "@/server/services/expenses.service";

export async function recordExpenseAction(input: ExpenseInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recordExpense({ ...expenseSchema.parse(input), createdById: user.id });
  });
}

export async function deleteExpenseAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deleteExpense(id, user.id);
  });
}
