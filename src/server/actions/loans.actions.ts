"use server";

import {
  loanPaymentSchema,
  loanPayoffSchema,
  loanPrepaymentSchema,
  loanRateChangeSchema,
  loanSchema,
  loanWriteOffSchema,
  type LoanFormInput,
  type LoanPaymentFormInput,
  type LoanPayoffInput,
  type LoanPrepaymentInput,
  type LoanRateChangeInput,
  type LoanWriteOffInput,
} from "@/lib/validation/loan";
import { mutate, requireAccounting } from "@/server/action";
import * as loans from "@/server/services/loans.service";

export async function createLoanAction(input: LoanFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    return loans.createLoan({ ...loanSchema.parse(input), createdById: user.id });
  });
}

export async function recordLoanPaymentAction(input: LoanPaymentFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await loans.recordLoanPayment({ ...loanPaymentSchema.parse(input), createdById: user.id });
  });
}

export async function recordLoanPrepaymentAction(input: LoanPrepaymentInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const parsed = loanPrepaymentSchema.parse(input);
    await loans.recordLoanPrepayment({ ...parsed, createdById: user.id });
  });
}

export async function recordLoanPayoffAction(input: LoanPayoffInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await loans.recordLoanPayoff({ ...loanPayoffSchema.parse(input), createdById: user.id });
  });
}

export async function recordLoanRateChangeAction(input: LoanRateChangeInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const parsed = loanRateChangeSchema.parse(input);
    await loans.recordLoanRateChange({ ...parsed, createdById: user.id });
  });
}

export async function recordLoanWriteOffAction(input: LoanWriteOffInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await loans.recordLoanWriteOff({ ...loanWriteOffSchema.parse(input), createdById: user.id });
  });
}

/** Undo what was recorded last, or delete a loan nothing happened to yet. */
export async function undoLoanStepAction(loanId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    return loans.undoLastLoanStep(loanId, user.id);
  });
}
