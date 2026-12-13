import { z } from "zod";

export const landedCostSchema = z
  .object({
    purchaseId: z.string().min(1),
    selectedLineIds: z.array(z.string().min(1)),
    totalCost: z.number().nonnegative("Amount cannot be negative"),
    ppnImpor: z.number().nonnegative("Amount cannot be negative").optional(),
    offsetAccountId: z.string().min(1, "Choose where the cost is owed/paid"),
    date: z.date(),
    reference: z.string().optional(),
    memo: z.string().optional(),
  })
  .refine((v) => v.totalCost + (v.ppnImpor ?? 0) > 0, {
    message: "Enter a bea masuk or PPN Impor amount greater than zero",
    path: ["totalCost"],
  })
  // Bea masuk is allocated into inventory, so it needs selected products.
  .refine((v) => v.totalCost <= 0 || v.selectedLineIds.length >= 1, {
    message: "Select at least one product the bea masuk applies to",
    path: ["selectedLineIds"],
  });

export type LandedCostFormInput = z.infer<typeof landedCostSchema>;
