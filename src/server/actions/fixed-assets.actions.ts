"use server";

import {
  disposeAssetSchema,
  fixedAssetSchema,
  improveAssetSchema,
  recordDepreciationSchema,
  revalueAssetSchema,
  type DisposeAssetInput,
  type FixedAssetFormInput,
  type ImproveAssetInput,
  type RecordDepreciationInput,
  type RevalueAssetInput,
} from "@/lib/validation/fixed-asset";
import { mutate, requireAccounting } from "@/server/action";
import * as assets from "@/server/services/fixed-assets.service";

export async function createFixedAssetAction(input: FixedAssetFormInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    return assets.createFixedAsset({ ...fixedAssetSchema.parse(input), createdById: user.id });
  });
}

export async function recordDepreciationAction(input: RecordDepreciationInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    const parsed = recordDepreciationSchema.parse(input);
    await assets.recordDepreciation({ ...parsed, createdById: user.id });
  });
}

export async function disposeAssetAction(input: DisposeAssetInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await assets.disposeAsset({ ...disposeAssetSchema.parse(input), createdById: user.id });
  });
}

export async function improveAssetAction(input: ImproveAssetInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await assets.improveAsset({ ...improveAssetSchema.parse(input), createdById: user.id });
  });
}

export async function revalueAssetAction(input: RevalueAssetInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await assets.revalueAsset({ ...revalueAssetSchema.parse(input), createdById: user.id });
  });
}

/** Undo what was recorded last, or delete an asset nothing happened to yet. */
export async function undoAssetStepAction(assetId: string) {
  return mutate(async () => {
    const user = await requireAccounting();
    return assets.undoLastAssetStep(assetId, user.id);
  });
}
