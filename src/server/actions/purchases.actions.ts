"use server";

import { purchaseSchema, type PurchaseInput } from "@/lib/validation/purchase";
import { mutate, requireAccounting } from "@/server/action";
import { deletePurchase, recordPurchase, updatePurchase } from "@/server/services/purchases.service";

export async function recordPurchaseAction(input: PurchaseInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const { id } = await recordPurchase({ ...purchaseSchema.parse(input), createdById: user.id });
    return { id };
  });
}

export async function updatePurchaseAction(id: string, input: PurchaseInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await updatePurchase(id, purchaseSchema.parse(input), user.id);
    return { id };
  });
}

export async function deletePurchaseAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deletePurchase(id, user.id);
  });
}
