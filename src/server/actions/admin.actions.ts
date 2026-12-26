"use server";

import { z } from "zod";
import { resetDataSchema, type ResetDataInput } from "@/lib/validation/admin";
import { mutate, requireAdmin } from "@/server/action";
import { setLockedDay } from "@/server/services/period.service";
import { reauthenticate } from "@/server/services/reauth.service";
import { resetAllData } from "@/server/services/reset.service";

/** Close the books through a day (YYYY-MM-DD). `null` opens them again. */
export async function setPeriodLockAction(day: string | null) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await setLockedDay(z.iso.date("Pick a date").nullable().parse(day), admin.id);
  });
}

export async function resetDataAction(input: ResetDataInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    const { email, password, token } = resetDataSchema.parse(input);
    await reauthenticate(admin.id, email, password, token);
    await resetAllData(admin.id);
  });
}
