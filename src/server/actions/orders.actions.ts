"use server";

import { after } from "next/server";
import { draftOrderSchema, type DraftOrderFormInput } from "@/lib/validation/order";
import { mutate, requireAccounting, requireRole } from "@/server/action";
import { sendInvoiceNotice } from "@/server/services/notifications.service";
import { approveOrder, createDraftOrder, rejectOrder } from "@/server/services/orders.service";
import { getSalesmanForUser } from "@/server/services/salesmen.service";

export async function createDraftOrderAction(input: DraftOrderFormInput) {
  return mutate(async () => {
    const user = await requireRole("SALESMAN", "ADMIN");
    const order = draftOrderSchema.parse(input);
    // Whoever files the order made the sale. Only an admin can file it for
    // someone else.
    const me = user.role === "SALESMAN" ? await getSalesmanForUser(user.id) : null;
    const { id } = await createDraftOrder({
      ...order,
      salesmanId: me?.id ?? order.salesmanId,
      createdById: user.id,
    });
    return { id };
  });
}

export async function approveOrderAction(saleId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await approveOrder(saleId, user.id);
    // Sends the customer their invoice, once the order is approved. Does nothing
    // until WhatsApp is set up, and can't undo or delay the approval.
    after(() => sendInvoiceNotice(saleId, user.id));
  });
}

export async function rejectOrderAction(saleId: string, reason?: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rejectOrder(saleId, user.id, reason);
  });
}
