import { z } from "zod";
import { dateField } from "@/lib/validation/date";

const loanFields = z.object({
  reference: z.string().optional(),
  lenderName: z.string().min(1, "Lender is required"),
  lenderType: z.enum(["BANK", "LEASING", "SHAREHOLDER", "AFFILIATE", "OTHER"]),
  principal: z.number().positive("Principal must be greater than zero"),
  // Stored as a fraction: 0.12 = 12%/yr. The form converts the percent input.
  annualInterestRate: z
    .number()
    .min(0, "Rate cannot be negative")
    .max(1, "Enter the rate as a fraction (0.12 = 12%)"),
  rateType: z.enum(["FIXED", "FLOATING"]),
  interestMethod: z.enum(["FLAT", "ANUITAS", "EFEKTIF"]),
  frequency: z.enum(["MONTHLY", "QUARTERLY", "BULLET"]),
  termMonths: z.number().int().positive("Term must be at least one month"),
  startDate: dateField,
  firstDueDate: dateField,
  loanAccountId: z.string().min(1, "Choose the loan payable account"),
  disbursementAccountId: z.string().min(1, "Choose the disbursement account"),
  interestAccountId: z.string().min(1, "Choose the interest account"),
  notes: z.string().optional(),
});

export const loanSchema = loanFields
  .refine((v) => v.firstDueDate >= v.startDate, {
    message: "The first installment can't be due before the loan starts",
    path: ["firstDueDate"],
  })
  // A quarter that is cut short would be charged interest but have no installment.
  .refine((v) => v.frequency !== "QUARTERLY" || v.termMonths % 3 === 0, {
    message: "With quarterly installments the term must be a multiple of 3 months",
    path: ["termMonths"],
  });

export type LoanFormInput = z.infer<typeof loanSchema>;

export const loanPaymentSchema = z.object({
  installmentId: z.string().min(1),
  date: dateField,
  paymentAccountId: z.string().min(1, "Choose the cash/bank account"),
});

export type LoanPaymentFormInput = z.infer<typeof loanPaymentSchema>;

export const loanPrepaymentSchema = z.object({
  loanId: z.string().min(1),
  date: dateField,
  amount: z.number().positive("Prepayment must be greater than zero"),
  paymentAccountId: z.string().min(1, "Choose the cash/bank account"),
});
export type LoanPrepaymentInput = z.infer<typeof loanPrepaymentSchema>;

export const loanPayoffSchema = z.object({
  loanId: z.string().min(1),
  date: dateField,
  paymentAccountId: z.string().min(1, "Choose the cash/bank account"),
  settlementAmount: z.number().positive().nullable().optional(),
});
export type LoanPayoffInput = z.infer<typeof loanPayoffSchema>;

export const loanRateChangeSchema = z.object({
  loanId: z.string().min(1),
  date: dateField,
  newAnnualRate: z
    .number()
    .min(0, "Rate cannot be negative")
    .max(1, "Enter the rate as a fraction (0.12 = 12%)"),
});
export type LoanRateChangeInput = z.infer<typeof loanRateChangeSchema>;

export const loanWriteOffSchema = z.object({
  loanId: z.string().min(1),
  date: dateField,
  creditAccountId: z.string().min(1, "Choose the offset account"),
  note: z.string().optional(),
});
export type LoanWriteOffInput = z.infer<typeof loanWriteOffSchema>;
