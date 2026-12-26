"use server";

import { landedCostSchema, type LandedCostFormInput } from "@/lib/validation/landed-cost";
import { mutate, requireAccounting, run } from "@/server/action";
import {
  deleteLandedCost,
  previewLandedCost,
  recordLandedCost,
} from "@/server/services/landed-cost.service";

export async function previewLandedCostAction(input: {
  purchaseId: string;
  selectedLineIds: string[];
  totalCost: number;
}) {
  return run(async () => {
    await requireAccounting();
    return previewLandedCost(input);
  });
}

export async function recordLandedCostAction(input: LandedCostFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await recordLandedCost({ ...landedCostSchema.parse(input), createdById: user.id });
  });
}

export async function deleteLandedCostAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await deleteLandedCost(id, user.id);
  });
}
