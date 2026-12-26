"use server";

import { z } from "zod";
import { EXPENSE_REQUESTS_DIR } from "@/lib/uploads";
import { expenseClaimSchema, type ExpenseClaimInput } from "@/lib/validation/expense";
import { mutate, requireAccounting, requireRole } from "@/server/action";
import { UserError } from "@/server/errors";
import * as claims from "@/server/services/expense-requests.service";
import { checkUpload, storeUpload } from "@/server/uploads";

export async function createExpenseRequestAction(input: ExpenseClaimInput) {
  return mutate(async () => {
    const user = await requireRole();
    const { id } = await claims.createExpenseRequest({
      ...expenseClaimSchema.parse(input),
      createdById: user.id,
    });
    return { id };
  });
}

export async function approveExpenseRequestAction(
  id: string,
  paidFromAccountId: string,
  approvedAmount?: number | null
) {
  return mutate(async () => {
    const user = await requireAccounting();
    const accountId = z.string().min(1, "Choose a cash/bank account").parse(paidFromAccountId);
    await claims.approveExpenseRequest(id, user.id, accountId, approvedAmount);
  });
}

export async function rejectExpenseRequestAction(id: string, reason?: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await claims.rejectExpenseRequest(id, user.id, reason);
  });
}

export async function requestMoreProofAction(id: string, note?: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await claims.requestMoreProofExpenseRequest(id, user.id, note);
  });
}

/** Attach or replace the receipt of a claim: whoever filed it, or accounting. */
export async function uploadExpenseProofAction(form: FormData) {
  return mutate(async () => {
    const user = await requireRole();
    const file = checkUpload(form.get("file"));
    const id = String(form.get("id"));
    const claim = await claims.getExpenseRequestProof(id);
    const allowed =
      user.role === "ADMIN" || user.role === "BOOKKEEPER" || claim?.createdById === user.id;
    if (!claim || !allowed) {
      throw new UserError(
        "This claim no longer exists. Reload the page.",
        "Pengajuan ini sudah tidak ada. Muat ulang halaman."
      );
    }
    // Once decided, the receipt it was decided on stays as it is.
    if (claim.status !== "PENDING" && claim.status !== "NEEDS_PROOF") {
      throw new UserError(
        "This claim was already approved or rejected, so its receipt can't change.",
        "Pengajuan ini sudah disetujui atau ditolak, jadi buktinya tidak bisa diganti."
      );
    }
    await claims.setExpenseRequestProof(id, await storeUpload(EXPENSE_REQUESTS_DIR, id, file));
  });
}
