import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const employeeSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  position: z.string().optional(),
  baseSalary: z.number().nonnegative("Salary cannot be negative"),
  active: z.boolean(),
  npwp: z.string().optional(),
  notes: z.string().optional(),
});
export type EmployeeFormInput = z.infer<typeof employeeSchema>;

export const payrollItemSchema = z.object({
  employeeId: z.string().nullable().optional(),
  employeeName: z.string().trim().min(1, "Name is required"),
  position: z.string().nullable().optional(),
  grossSalary: z.number().nonnegative(),
  allowances: z.number().nonnegative(),
  bonus: z.number().nonnegative(),
  deductionBpjs: z.number().nonnegative(),
  deductionPph21: z.number().nonnegative(),
  deductionOther: z.number().nonnegative(),
});

export const createRunSchema = z.object({
  periodYear: z.number().int().min(2000, "Check the year").max(2100, "Check the year"),
  periodMonth: z.number().int().min(1).max(12),
  payDate: dateField,
  reference: z.string().optional(),
});
export type CreateRunInput = z.infer<typeof createRunSchema>;

export const updateRunItemsSchema = z.object({
  runId: z.string().min(1),
  items: z.array(payrollItemSchema),
});
export type UpdateRunItemsInput = z.infer<typeof updateRunItemsSchema>;

export const postRunSchema = updateRunItemsSchema.extend({
  cashAccountId: z.string().min(1, "Choose the cash/bank account"),
});
export type PostRunInput = z.infer<typeof postRunSchema>;
