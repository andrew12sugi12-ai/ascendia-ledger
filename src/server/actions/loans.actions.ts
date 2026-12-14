"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  loanSchema,
  loanPaymentSchema,
  type LoanFormInput,
  type LoanPaymentFormInput,
} from "@/lib/validation/loan";
import { createLoan, recordLoanPayment } from "@/server/services/loans.service";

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
