"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import {
  fixedAssetSchema,
  recordDepreciationSchema,
  type FixedAssetFormInput,
  type RecordDepreciationInput,
} from "@/lib/validation/fixed-asset";
import { createFixedAsset, recordDepreciation } from "@/server/services/fixed-assets.service";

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
