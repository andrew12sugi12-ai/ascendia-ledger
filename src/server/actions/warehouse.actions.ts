"use server";

import { after } from "next/server";
import { z } from "zod";
import { DELIVERIES_DIR } from "@/lib/uploads";
import { prisma } from "@/lib/prisma";
import { quantityField } from "@/lib/validation/quantity";
import { mutate, requireAccounting, requireRole } from "@/server/action";
import { UserError } from "@/server/errors";
import { sendDeliveryNotice } from "@/server/services/notifications.service";
import { receiveOrder } from "@/server/services/purchases.service";
import { receiveSalesReturn } from "@/server/services/sales-return.service";
import * as warehouse from "@/server/services/warehouse.service";
import { checkUpload, storeUpload } from "@/server/uploads";

// Warehouse work is done by the warehouse. Admins can do everything too.
const requireWarehouse = () => requireRole("WAREHOUSE", "ADMIN");

type Counts = { lineId: string; receivedQty: number }[];

export async function markReceivedAction(purchaseId: string, counts: Counts, note?: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.markPurchaseReceived(purchaseId, user.id, counts, note);
  });
}

const count = z.union([z.literal(0), quantityField]);

const countedSchema = z
  .array(
    z.object({
      productId: z.string(),
      left: z.number(),
      quantity: count,
    })
  )
  .max(1000);

/** Goods of an order arrived: they go into stock, and the supplier's bill is made. */
export async function receiveOrderAction(
  orderId: string,
  counted: z.infer<typeof countedSchema>,
  note?: string
) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await receiveOrder(orderId, countedSchema.parse(counted), note, user.id);
  });
}

const countedBackSchema = z
  .array(z.object({ lineId: z.string(), good: count, damaged: count }))
  .max(1000);

/** Goods a toko sent back arrived: the good ones go into stock, and the toko is credited. */
export async function receiveReturnAction(
  returnId: string,
  counted: z.infer<typeof countedBackSchema>,
  note?: string
) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await receiveSalesReturn(returnId, countedBackSchema.parse(counted), note, user.id);
  });
}

export async function createSuratJalanAction(
  saleId: string,
  opts: {
    driver?: string;
    vehicle?: string;
    notes?: string;
    lines: { productId: string; quantity: number }[];
  }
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

/** The photo of the surat jalan the toko signed. A new one takes the old one's place. */
export async function uploadDeliveryProofAction(form: FormData) {
  return mutate(async () => {
    await requireRole("WAREHOUSE", "ADMIN", "BOOKKEEPER");
    const file = checkUpload(form.get("file"));
    const note = await prisma.deliveryNote.findUnique({
      where: { id: String(form.get("id")) },
      select: { id: true },
    });
    if (!note) {
      throw new UserError(
        "This surat jalan no longer exists. Reload the page.",
        "Surat jalan ini sudah tidak ada. Muat ulang halaman."
      );
    }
    const stored = await storeUpload(DELIVERIES_DIR, note.id, file);
    await prisma.deliveryNote.update({
      where: { id: note.id },
      data: { proofPath: stored.path, proofName: stored.name, proofType: stored.type },
    });
  });
}

/** The rest of an order isn't going to be sent. It touches the invoice, so accounting decides. */
export async function closeDeliveryAction(saleId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await warehouse.closeDelivery(saleId, user.id);
  });
}

export async function markReturnReceivedAction(returnId: string, counts: Counts, note?: string) {
  return mutate(async () => {
    const user = await requireWarehouse();
    await warehouse.markReturnReceived(returnId, user.id, counts, note);
  });
}
