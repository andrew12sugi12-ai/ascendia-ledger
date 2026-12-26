import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const landedCostSchema = z
  .object({
    purchaseId: z.string().min(1),
    selectedLineIds: z.array(z.string().min(1)),
    // FOB -> CIF -> Nilai Impor cost stack, all allocated into inventory.
    freight: z.number().nonnegative("Amount cannot be negative").optional(),
    insurance: z.number().nonnegative("Amount cannot be negative").optional(),
    beaMasuk: z.number().nonnegative("Amount cannot be negative").optional(),
    ppnImpor: z.number().nonnegative("Amount cannot be negative").optional(),
    offsetAccountId: z.string().min(1, "Choose where the cost is owed/paid"),
    date: dateField,
    reference: z.string().optional(),
    memo: z.string().optional(),
  })
  .refine(
    (v) => (v.freight ?? 0) + (v.insurance ?? 0) + (v.beaMasuk ?? 0) + (v.ppnImpor ?? 0) > 0,
    { message: "Enter an import cost or PPN Impor amount greater than zero", path: ["beaMasuk"] }
  )
  // Allocatable costs (freight/insurance/bea masuk) need selected products.
  .refine(
    (v) => (v.freight ?? 0) + (v.insurance ?? 0) + (v.beaMasuk ?? 0) <= 0 || v.selectedLineIds.length >= 1,
    { message: "Select at least one product the import costs apply to", path: ["selectedLineIds"] }
  );

export type LandedCostFormInput = z.infer<typeof landedCostSchema>;
