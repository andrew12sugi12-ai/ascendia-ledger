"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { EXPENSE_CATEGORIES } from "@/lib/validation/expense";
import {
  createExpenseRequest,
  approveExpenseRequest,
  rejectExpenseRequest,
  requestMoreProofExpenseRequest,
  setExpenseRequestProof,
  getExpenseRequestProof,
} from "@/server/services/expense-requests.service";

async function requireRole(roles: string[]) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || !role || !roles.includes(role)) {
    throw new Error("Not authorized");
  }
  return session.user;
}

const expenseRequestSchema = z.object({
  date: z.coerce.date(),
  description: z.string().min(1, "Description is required").max(300),
  amount: z.number().positive("Amount must be greater than zero"),
  category: z.enum(EXPENSE_CATEGORIES),
});

export type ExpenseRequestResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

export async function createExpenseRequestAction(
  input: z.infer<typeof expenseRequestSchema>
): Promise<ExpenseRequestResult> {
  const user = await requireRole(["SALESMAN", "WAREHOUSE", "ADMIN", "BOOKKEEPER"]);
  const parsed = expenseRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid request" };
  }
  try {
    const req = await createExpenseRequest({ ...parsed.data, createdById: user.id });
    revalidatePath("/salesman");
    revalidatePath("/salesman/expenses");
    revalidatePath("/warehouse/expenses");
    revalidatePath("/approvals");
    return { ok: true, id: req.id };
  } catch (err) {
    console.error("createExpenseRequestAction failed", err);
    return { ok: false, message: "Could not submit the expense request." };
  }
}

export async function approveExpenseRequestAction(
  id: string,
  paidFromAccountId: string,
  approvedAmount?: number | null
): Promise<ExpenseRequestResult> {
  const user = await requireRole(["ADMIN", "BOOKKEEPER"]);
  if (!paidFromAccountId) return { ok: false, message: "Choose a cash/bank account" };
  try {
    await approveExpenseRequest(id, user.id, paidFromAccountId, approvedAmount);
  } catch (err) {
    console.error("approveExpenseRequestAction failed", err);
    return { ok: false, message: err instanceof Error ? err.message : "Could not approve." };
  }
  revalidatePath("/approvals");
  revalidatePath("/expenses");
  revalidatePath("/salesman");
  revalidatePath("/salesman/expenses");
  revalidatePath("/warehouse/expenses");
  revalidatePath("/reports/trial-balance");
  revalidatePath("/reports/income-statement");
  revalidatePath("/reports/balance-sheet");
  return { ok: true, id };
}

export async function rejectExpenseRequestAction(
  id: string,
  reason?: string
): Promise<ExpenseRequestResult> {
  const user = await requireRole(["ADMIN", "BOOKKEEPER"]);
  try {
    await rejectExpenseRequest(id, user.id, reason);
  } catch (err) {
    console.error("rejectExpenseRequestAction failed", err);
    return { ok: false, message: err instanceof Error ? err.message : "Could not reject." };
  }
  revalidatePath("/approvals");
  revalidatePath("/salesman");
  revalidatePath("/salesman/expenses");
  revalidatePath("/warehouse/expenses");
  return { ok: true, id };
}

export async function requestMoreProofAction(
  id: string,
  note?: string
): Promise<ExpenseRequestResult> {
  const user = await requireRole(["ADMIN", "BOOKKEEPER"]);
  try {
    await requestMoreProofExpenseRequest(id, user.id, note);
  } catch (err) {
    console.error("requestMoreProofAction failed", err);
    return { ok: false, message: err instanceof Error ? err.message : "Could not update." };
  }
  revalidatePath("/approvals");
  revalidatePath("/salesman");
  revalidatePath("/salesman/expenses");
  revalidatePath("/warehouse/expenses");
  return { ok: true, id };
}

// Upload (or replace) the bukti transaksi image/PDF for a request. The salesman or
// warehouse user who owns it, or an admin/bookkeeper.
export async function uploadExpenseProofAction(formData: FormData): Promise<ExpenseRequestResult> {
  const user = await requireRole(["SALESMAN", "WAREHOUSE", "ADMIN", "BOOKKEEPER"]);
  const id = String(formData.get("id") ?? "");
  const file = formData.get("file");
  if (!id) return { ok: false, message: "Missing request id" };
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "No file provided" };

  const { default: path } = await import("path");
  const fs = await import("fs/promises");
  const { EXPENSE_REQUESTS_DIR, ALLOWED_TYPES, MAX_BYTES, ensureDir } = await import("@/lib/uploads");

  if (!ALLOWED_TYPES.includes(file.type)) {
    return { ok: false, message: "Only JPG, PNG, WEBP or PDF allowed" };
  }
  if (file.size > MAX_BYTES) return { ok: false, message: "File must be 5MB or smaller" };

  // Owner (or admin/bookkeeper) only.
  const existing = await getExpenseRequestProof(id);
  if (!existing) return { ok: false, message: "Expense request not found" };
  if (
    (user.role === "SALESMAN" || user.role === "WAREHOUSE") &&
    existing.createdById !== user.id
  ) {
    return { ok: false, message: "Not authorized" };
  }

  try {
    await ensureDir(EXPENSE_REQUESTS_DIR);
    const ext = (path.extname(file.name) || "").slice(0, 10);
    const stored = `${id}${ext}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    await fs.writeFile(path.join(EXPENSE_REQUESTS_DIR, stored), buffer);
    await setExpenseRequestProof(id, { path: stored, name: file.name, type: file.type });
  } catch (err) {
    console.error("uploadExpenseProofAction failed", err);
    return { ok: false, message: err instanceof Error ? err.message : "Could not upload." };
  }
  revalidatePath("/salesman");
  revalidatePath("/approvals");
  return { ok: true, id };
}
