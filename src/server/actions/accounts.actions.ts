"use server";

import { accountSchema, type AccountInput } from "@/lib/validation/account";
import { mutate, requireAccounting, requireAdmin } from "@/server/action";
import * as accounts from "@/server/services/accounts.service";

export async function createAccountAction(input: AccountInput) {
  return mutate(async () => {
    await requireAccounting();
    const { id } = await accounts.createAccount(accountSchema.parse(input));
    return { id };
  });
}

export async function updateAccountAction(id: string, input: AccountInput) {
  return mutate(async () => {
    const user = await requireAccounting();
    await accounts.updateAccount(id, accountSchema.parse(input), user.id);
    return { id };
  });
}

export async function deleteAccountAction(id: string) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await accounts.deleteAccount(id, admin.id);
  });
}
