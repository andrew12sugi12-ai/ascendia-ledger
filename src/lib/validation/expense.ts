import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const EXPENSE_CATEGORIES = ["OPERATIONAL", "FIXED", "SALES", "OTHER"] as const;

/** What a salesman or the warehouse asks back: it is paid only once approved. */
export const expenseClaimSchema = z.object({
  date: dateField,
  description: z.string().trim().min(1, "Description is required").max(300),
  amount: z.number().positive("Amount must be greater than zero"),
  category: z.enum(EXPENSE_CATEGORIES),
});

export const expenseSchema = expenseClaimSchema.extend({
  paidFromAccountId: z.string().min(1, "Account is required"),
});

export type ExpenseClaimInput = z.infer<typeof expenseClaimSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;

/** An expense that comes back every month, from the first date on. */
export const recurringExpenseSchema = expenseSchema
  .omit({ date: true })
  .extend({ firstDate: dateField });

export type RecurringExpenseInput = z.infer<typeof recurringExpenseSchema>;
