import { z } from "zod";
import { dateField } from "@/lib/validation/date";

export const fixedAssetSchema = z
  .object({
    name: z.string().min(1, "Name is required"),
    category: z.string().optional(),
    reference: z.string().optional(),
    acquisitionDate: dateField,
    acquisitionCost: z.number().positive("Cost must be greater than zero"),
    salvageValue: z.number().nonnegative("Salvage cannot be negative"),
    usefulLifeMonths: z.number().int().positive("Useful life must be at least one month"),
    method: z.enum(["STRAIGHT_LINE", "DECLINING_BALANCE"]),
    assetAccountId: z.string().min(1, "Choose the asset account"),
    accumulatedAccountId: z.string().min(1, "Choose the accumulated depreciation account"),
    expenseAccountId: z.string().min(1, "Choose the depreciation expense account"),
    postAcquisition: z.boolean(),
    fundingAccountId: z.string().nullable().optional(),
    notes: z.string().optional(),
  })
  .refine((v) => v.salvageValue <= v.acquisitionCost, {
    message: "Salvage value cannot exceed the cost",
    path: ["salvageValue"],
  })
  .refine((v) => !v.postAcquisition || !!v.fundingAccountId, {
    message: "Choose the account the asset was paid from",
    path: ["fundingAccountId"],
  });

export type FixedAssetFormInput = z.infer<typeof fixedAssetSchema>;

export const recordDepreciationSchema = z.object({
  entryId: z.string().min(1),
  date: dateField.optional(),
});
export type RecordDepreciationInput = z.infer<typeof recordDepreciationSchema>;

export const disposeAssetSchema = z
  .object({
    assetId: z.string().min(1),
    date: dateField,
    proceeds: z.number().min(0, "Proceeds cannot be negative"),
    cashAccountId: z.string().nullable().optional(),
    note: z.string().optional(),
  })
  .refine((v) => v.proceeds === 0 || !!v.cashAccountId, {
    message: "Choose where the proceeds landed",
    path: ["cashAccountId"],
  });
export type DisposeAssetInput = z.infer<typeof disposeAssetSchema>;

export const improveAssetSchema = z.object({
  assetId: z.string().min(1),
  date: dateField,
  amount: z.number().positive("Amount must be greater than zero"),
  fundingAccountId: z.string().min(1, "Choose the funding account"),
  extraMonths: z.number().int().min(0).optional(),
  note: z.string().optional(),
});
export type ImproveAssetInput = z.infer<typeof improveAssetSchema>;

export const revalueAssetSchema = z.object({
  assetId: z.string().min(1),
  date: dateField,
  newBookValue: z.number().min(0, "New carrying value cannot be negative"),
  extraMonths: z.number().int().min(0).optional(),
  note: z.string().optional(),
});
export type RevalueAssetInput = z.infer<typeof revalueAssetSchema>;
