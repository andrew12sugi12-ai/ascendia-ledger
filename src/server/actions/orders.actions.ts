"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import { InsufficientStockError } from "@/server/errors";
import {
  createDraftOrder,
  approveOrder,
  rejectOrder,
} from "@/server/services/orders.service";
import { sendInvoiceNotice } from "@/server/services/notifications.service";

async function requireRole(roles: string[]) {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || !role || !roles.includes(role)) {
    throw new Error("Not authorized");
  }
  return session.user;
}

const draftOrderSchema = z.object({
  customerId: z.string().min(1, "Choose a customer"),
  salesmanId: z.string().optional().nullable(),
  reference: z.string().max(120).optional().nullable(),
  isPpn: z.boolean().optional(),
  discountRatePct: z.number().min(0).max(100).optional().nullable(),
  discountAmount: z.number().min(0).optional().nullable(),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().positive("Quantity must be greater than 0"),
        unitPrice: z.number().min(0),
      })
    )
    .min(1, "Add at least one item"),
});

export type OrderResult =
  | { ok: true; id: string }
  | { ok: false; message: string };

// Salesman (or admin) files a draft order. Returns a structured result so stock
// errors reach the UI (Next redacts thrown server-action messages in prod).
export async function createDraftOrderAction(
  input: z.infer<typeof draftOrderSchema>
): Promise<OrderResult> {
  const user = await requireRole(["SALESMAN", "ADMIN"]);
  const parsed = draftOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid order" };
  }
  try {
    const sale = await createDraftOrder({ ...parsed.data, createdById: user.id });
    revalidatePath("/salesman");
    revalidatePath("/approvals");
    return { ok: true, id: sale.id };
  } catch (err) {
    if (err instanceof InsufficientStockError) return { ok: false, message: err.message };
    console.error("createDraftOrderAction failed", err);
    return { ok: false, message: "Could not create the order." };
  }
}

export async function approveOrderAction(saleId: string): Promise<OrderResult> {
  const user = await requireRole(["ADMIN", "BOOKKEEPER"]);
  try {
    await approveOrder(saleId, user.id);
  } catch (err) {
    if (err instanceof InsufficientStockError) return { ok: false, message: err.message };
    console.error("approveOrderAction failed", err);
    return { ok: false, message: "Could not approve the order." };
  }
  // Best-effort: send the Faktur to the customer now that the order is approved.
  // Never blocks or fails the approval (inert until a template is configured).
  await sendInvoiceNotice(saleId, user.id);
  revalidatePath("/approvals");
  revalidatePath("/sales");
  revalidatePath("/warehouse/deliveries");
  revalidatePath("/warehouse");
  revalidatePath("/reports/trial-balance");
  revalidatePath("/reports/income-statement");
  revalidatePath("/reports/balance-sheet");
  return { ok: true, id: saleId };
}

export async function rejectOrderAction(saleId: string, reason?: string): Promise<OrderResult> {
  const user = await requireRole(["ADMIN", "BOOKKEEPER"]);
  try {
    await rejectOrder(saleId, user.id, reason);
  } catch (err) {
    console.error("rejectOrderAction failed", err);
    return { ok: false, message: "Could not reject the order." };
  }
  revalidatePath("/approvals");
  return { ok: true, id: saleId };
}
