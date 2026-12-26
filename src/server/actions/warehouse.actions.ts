"use server";

import { after } from "next/server";
import { mutate, requireRole } from "@/server/action";
import { sendDeliveryNotice } from "@/server/services/notifications.service";
import * as warehouse from "@/server/services/warehouse.service";

// Warehouse work is done by the warehouse. Admins can do everything too.
const requireWarehouse = () => requireRole("WAREHOUSE", "ADMIN");

type Counts = { lineId: string; receivedQty: number }[];

export async function markReceivedAction(purchaseId: string, counts: Counts, note?: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.markPurchaseReceived(purchaseId, user.id, counts, note);
  });
}

export async function createSuratJalanAction(
  saleId: string,
  opts: { driver?: string; vehicle?: string; notes?: string }
) {
  return mutate(async () => {
    const user = await requireWarehouse();
    const { id, number } = await warehouse.createDeliveryNote(saleId, user.id, opts);
    // Tells the customer the goods are on their way. Does nothing until WhatsApp
    // is set up, and can't undo or delay the surat jalan.
    after(() => sendDeliveryNotice(id, user.id));
    return { id, number };
  });
}

export async function cancelSuratJalanAction(deliveryNoteId: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.cancelDeliveryNote(deliveryNoteId, user.id);
  });
}

export async function markDeliveredAction(deliveryNoteId: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.markDelivered(deliveryNoteId, user.id);
  });
}

export async function markReturnReceivedAction(returnId: string, counts: Counts, note?: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.markReturnReceived(returnId, user.id, counts, note);
  });
}
