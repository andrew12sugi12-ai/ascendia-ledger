import { z } from "zod";

export const loanSchema = z.object({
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
  startDate: z.date(),
  firstDueDate: z.date(),
  loanAccountId: z.string().min(1, "Choose the loan payable account"),
  disbursementAccountId: z.string().min(1, "Choose the disbursement account"),
  interestAccountId: z.string().min(1, "Choose the interest account"),
  notes: z.string().optional(),
});

export type LoanFormInput = z.infer<typeof loanSchema>;

export const loanPaymentSchema = z.object({
  installmentId: z.string().min(1),
  date: z.date(),
  paymentAccountId: z.string().min(1, "Choose the cash/bank account"),
});

export type LoanPaymentFormInput = z.infer<typeof loanPaymentSchema>;
