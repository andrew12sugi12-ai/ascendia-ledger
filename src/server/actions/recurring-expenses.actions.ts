"use server";

import {
  expenseSchema,
  recurringExpenseSchema,
  type ExpenseInput,
  type RecurringExpenseInput,
} from "@/lib/validation/expense";
import { mutate, requireAccounting } from "@/server/action";
import * as recurring from "@/server/services/recurring-expenses.service";

export async function saveRecurringExpenseAction(id: string | null, input: RecurringExpenseInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const values = recurringExpenseSchema.parse(input);
    if (id) await recurring.updateRecurringExpense(id, values, user.id);
    else await recurring.createRecurringExpense(values, user.id);
  });
}

export async function setRecurringExpenseActiveAction(id: string, isActive: boolean) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recurring.setRecurringExpenseActive(id, isActive, user.id);
  });
}

export async function deleteRecurringExpenseAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recurring.deleteRecurringExpense(id, user.id);
  });
}

export async function recordRecurringExpenseAction(id: string, month: string, input: ExpenseInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recurring.recordRecurringExpense(id, month, expenseSchema.parse(input), user.id);
  });
}

export async function skipRecurringExpenseAction(id: string, month: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recurring.skipRecurringExpense(id, month, user.id);
  });
}
