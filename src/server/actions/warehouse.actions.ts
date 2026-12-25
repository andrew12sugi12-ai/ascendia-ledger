"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import * as warehouse from "@/server/services/warehouse.service";
import { sendDeliveryNotice } from "@/server/services/notifications.service";

// Warehouse work is done by WAREHOUSE staff; ADMIN can do everything too.
async function requireWarehouse() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "WAREHOUSE" && role !== "ADMIN")) {
    throw new Error("Warehouse access required");
  }
  return session.user;
}

export async function markReceivedAction(
  purchaseId: string,
  counts: { lineId: string; receivedQty: number }[],
  note?: string
) {
  const user = await requireWarehouse();
  await warehouse.markPurchaseReceived(purchaseId, user.id, counts, note);
  revalidatePath("/warehouse/receiving");
  revalidatePath("/warehouse");
}

export async function createSuratJalanAction(
  saleId: string,
  opts: { driver?: string; vehicle?: string; notes?: string }
) {
  const user = await requireWarehouse();
  const note = await warehouse.createDeliveryNote(saleId, user.id, opts);
  // Best-effort: send the Surat Jalan to the customer as the goods are dispatched.
  // Never blocks the warehouse flow (inert until a template is configured).
  await sendDeliveryNotice(note.id, user.id);
  revalidatePath("/warehouse/deliveries");
  revalidatePath("/warehouse");
  return { id: note.id, number: note.number };
}

export async function markDeliveredAction(deliveryNoteId: string) {
  const user = await requireWarehouse();
  await warehouse.markDelivered(deliveryNoteId, user.id);
  revalidatePath("/warehouse/deliveries");
  revalidatePath("/warehouse");
}

export async function markReturnReceivedAction(
  returnId: string,
  counts: { lineId: string; receivedQty: number }[],
  note?: string
) {
  const user = await requireWarehouse();
  await warehouse.markReturnReceived(returnId, user.id, counts, note);
  revalidatePath("/warehouse/returns");
  revalidatePath("/warehouse");
}
