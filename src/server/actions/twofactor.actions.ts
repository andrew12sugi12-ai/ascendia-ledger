"use server";

import { mutate, requireRole, run } from "@/server/action";
import {
  confirmTwoFactor,
  disableTwoFactor,
  startTwoFactor,
} from "@/server/services/twofactor.service";

export async function startTwoFactorAction() {
  return run(async () => {
    const user = await requireRole();
    return startTwoFactor(user.id);
  });
}

export async function confirmTwoFactorAction(token: string) {
  return mutate(async () => {
    const user = await requireRole();
    await confirmTwoFactor(user.id, token);
  });
}

export async function disableTwoFactorAction(token: string) {
  return mutate(async () => {
    const user = await requireRole();
    await disableTwoFactor(user.id, token);
  });
}
