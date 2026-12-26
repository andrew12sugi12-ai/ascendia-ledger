"use server";

import { z } from "zod";
import { mutate, requireAccounting, run } from "@/server/action";
import * as rebates from "@/server/services/rebate.service";

// Rebates are for admin and bookkeeper only. Salesmen never touch them: one
// invoice price for every toko, no secret deals.

const rebateSchema = z.object({
  customerId: z.string().min(1, "Choose a customer"),
  year: z.number().int().min(2000).max(2100),
  quarter: z.number().int().min(1).max(4),
  amount: z.number().positive("Amount must be greater than zero"),
  ratePct: z.number().min(0).max(100).nullish(),
  note: z.string().max(500).nullish(),
});

export async function previewRebateBasisAction(customerId: string, year: number, quarter: number) {
  return run(async () => {
    await requireAccounting();
    return rebates.getRebateBasis(customerId, year, quarter);
  });
}

export async function createRebateAction(input: z.infer<typeof rebateSchema>) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rebates.createRebate({ ...rebateSchema.parse(input), createdById: user.id });
  });
}

export async function applyRebateAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rebates.applyRebate(id, user.id);
  });
}

/** Take an applied rebate back off the customer's account. */
export async function undoRebateAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rebates.undoRebate(id, user.id);
  });
}

export async function forfeitRebateAction(id: string, note?: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rebates.forfeitRebate(id, note ?? null, user.id);
  });
}

export async function deleteRebateAction(id: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    await rebates.deleteRebate(id, user.id);
  });
}
