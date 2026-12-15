"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  loanSchema,
  loanPaymentSchema,
  loanPrepaymentSchema,
  loanPayoffSchema,
  loanRateChangeSchema,
  loanWriteOffSchema,
  type LoanFormInput,
  type LoanPaymentFormInput,
  type LoanPrepaymentInput,
  type LoanPayoffInput,
  type LoanRateChangeInput,
  type LoanWriteOffInput,
} from "@/lib/validation/loan";
import {
  createLoan,
  recordLoanPayment,
  recordLoanPrepayment,
  recordLoanPayoff,
  recordLoanRateChange,
  recordLoanWriteOff,
} from "@/server/services/loans.service";

async function requireUser() {
  const session = await auth();
  if (!session?.user) throw new Error("Not authenticated");
  return session.user;
}

export async function createLoanAction(input: LoanFormInput) {
  const user = await requireUser();
  const parsed = loanSchema.parse(input);
  const result = await createLoan({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath("/journal-entries");
  return result;
}

export async function recordLoanPaymentAction(input: LoanPaymentFormInput) {
  const user = await requireUser();
  const parsed = loanPaymentSchema.parse(input);
  const result = await recordLoanPayment({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath(`/liabilities/loans`);
  revalidatePath("/journal-entries");
  return result;
}

export async function recordLoanPrepaymentAction(input: LoanPrepaymentInput) {
  const user = await requireUser();
  const parsed = loanPrepaymentSchema.parse(input);
  const result = await recordLoanPrepayment({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath("/journal-entries");
  return result;
}

export async function recordLoanPayoffAction(input: LoanPayoffInput) {
  const user = await requireUser();
  const parsed = loanPayoffSchema.parse(input);
  const result = await recordLoanPayoff({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath("/journal-entries");
  return result;
}

export async function recordLoanRateChangeAction(input: LoanRateChangeInput) {
  const user = await requireUser();
  const parsed = loanRateChangeSchema.parse(input);
  const result = await recordLoanRateChange({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath("/journal-entries");
  return result;
}

export async function recordLoanWriteOffAction(input: LoanWriteOffInput) {
  const user = await requireUser();
  const parsed = loanWriteOffSchema.parse(input);
  const result = await recordLoanWriteOff({ ...parsed, createdById: user.id });
  revalidatePath("/liabilities/loans");
  revalidatePath("/journal-entries");
  return result;
}
