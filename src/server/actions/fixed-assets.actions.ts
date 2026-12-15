"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  fixedAssetSchema,
  recordDepreciationSchema,
  disposeAssetSchema,
  improveAssetSchema,
  revalueAssetSchema,
  type FixedAssetFormInput,
  type RecordDepreciationInput,
  type DisposeAssetInput,
  type ImproveAssetInput,
  type RevalueAssetInput,
} from "@/lib/validation/fixed-asset";
import {
  createFixedAsset,
  recordDepreciation,
  disposeAsset,
  improveAsset,
  revalueAsset,
} from "@/server/services/fixed-assets.service";

async function requireManage() {
  const session = await auth();
  const role = session?.user?.role;
  if (!session?.user || (role !== "ADMIN" && role !== "BOOKKEEPER")) {
    throw new Error("Not authorized");
  }
  return session.user;
}

export async function createFixedAssetAction(input: FixedAssetFormInput) {
  const user = await requireManage();
  const parsed = fixedAssetSchema.parse(input);
  const res = await createFixedAsset({ ...parsed, createdById: user.id });
  revalidatePath("/assets");
  revalidatePath("/journal-entries");
  return res;
}

export async function recordDepreciationAction(input: RecordDepreciationInput) {
  const user = await requireManage();
  const parsed = recordDepreciationSchema.parse(input);
  const res = await recordDepreciation({ ...parsed, createdById: user.id });
  revalidatePath("/assets");
  revalidatePath("/journal-entries");
  return res;
}

export async function disposeAssetAction(input: DisposeAssetInput) {
  const user = await requireManage();
  const parsed = disposeAssetSchema.parse(input);
  const res = await disposeAsset({ ...parsed, createdById: user.id });
  revalidatePath("/assets");
  revalidatePath("/journal-entries");
  return res;
}

export async function improveAssetAction(input: ImproveAssetInput) {
  const user = await requireManage();
  const parsed = improveAssetSchema.parse(input);
  const res = await improveAsset({ ...parsed, createdById: user.id });
  revalidatePath("/assets");
  revalidatePath("/journal-entries");
  return res;
}

export async function revalueAssetAction(input: RevalueAssetInput) {
  const user = await requireManage();
  const parsed = revalueAssetSchema.parse(input);
  const res = await revalueAsset({ ...parsed, createdById: user.id });
  revalidatePath("/assets");
  revalidatePath("/journal-entries");
  return res;
}
