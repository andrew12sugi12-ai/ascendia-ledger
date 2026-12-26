"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import * as rebateService from "@/server/services/rebate.service";

// Rebates are a credit/AR operation — admin and bookkeeper only. Salesmen never
// touch them (one invoice price for every toko; no secret deals).
async function requireBookkeeper() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "ADMIN" && role !== "BOOKKEEPER")) {
    throw new Error("Not authorized");
  }
  return session.user;
}

function revalidateRebates() {
  revalidatePath("/rebates");
  revalidatePath("/customers");
  revalidatePath("/reports/analytics");
}

const createSchema = z.object({
  customerId: z.string().min(1),
  year: z.coerce.number().int().min(2000).max(2100),
  quarter: z.coerce.number().int().min(1).max(4),
  amount: z.coerce.number().positive(),
  ratePct: z.coerce.number().min(0).max(100).optional().nullable(),
  note: z.string().max(500).optional().nullable(),
});

export type RebateActionResult =
  | { ok: true }
  | { ok: false; message: string };

export async function previewRebateBasisAction(customerId: string, year: number, quarter: number) {
  await requireBookkeeper();
  return rebateService.getRebateBasis(customerId, year, quarter);
}

export async function createRebateAction(input: unknown): Promise<RebateActionResult> {
  const user = await requireBookkeeper();
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input" };
  try {
    await rebateService.createRebate({ ...parsed.data, createdById: user.id });
    revalidateRebates();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not record rebate" };
  }
}

export async function applyRebateAction(id: string): Promise<RebateActionResult> {
  const user = await requireBookkeeper();
  try {
    await rebateService.applyRebate(id, { createdById: user.id });
    revalidateRebates();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not apply rebate" };
  }
}

export async function refreshRebateStatusAction(id: string): Promise<RebateActionResult> {
  await requireBookkeeper();
  try {
    await rebateService.refreshRebateStatus(id);
    revalidateRebates();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not refresh status" };
  }
}

export async function forfeitRebateAction(id: string, note?: string): Promise<RebateActionResult> {
  await requireBookkeeper();
  try {
    await rebateService.forfeitRebate(id, note ?? null);
    revalidateRebates();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not forfeit rebate" };
  }
}

export async function deleteRebateAction(id: string): Promise<RebateActionResult> {
  await requireBookkeeper();
  try {
    await rebateService.deleteRebate(id);
    revalidateRebates();
    return { ok: true };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not delete rebate" };
  }
}
