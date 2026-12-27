"use server";

import {
  portArrivalSchema,
  purchaseOrderSchema,
  type PortArrivalInput,
  type PurchaseOrderInput,
} from "@/lib/validation/purchase-order";
import { mutate, requireAccounting } from "@/server/action";
import * as orders from "@/server/services/purchase-orders.service";

export async function savePurchaseOrderAction(id: string | null, input: PurchaseOrderInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const values = purchaseOrderSchema.parse(input);
    if (!id) return { id: (await orders.createPurchaseOrder(values, user.id)).id };
    await orders.updatePurchaseOrder(id, values, user.id);
    return { id };
  });
}

export async function arriveAtPortAction(id: string, input: PortArrivalInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await orders.arriveAtPort(id, portArrivalSchema.parse(input), user.id);
  });
}

export async function undoArriveAtPortAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await orders.undoArriveAtPort(id, user.id);
  });
}

export async function closePurchaseOrderAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await orders.closePurchaseOrder(id, user.id);
  });
}

export async function reopenPurchaseOrderAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await orders.reopenPurchaseOrder(id, user.id);
  });
}

export async function deletePurchaseOrderAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await orders.deletePurchaseOrder(id, user.id);
  });
}
