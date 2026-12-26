"use server";

import {
  createUserSchema,
  resetPasswordSchema,
  updateUserSchema,
  type CreateUserInput,
  type ResetPasswordInput,
  type UpdateUserInput,
} from "@/lib/validation/user";
import { mutate, requireAdmin } from "@/server/action";
import * as users from "@/server/services/users.service";

export async function createUserAction(input: CreateUserInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await users.createUser(createUserSchema.parse(input), admin.id);
  });
}

export async function updateUserAction(id: string, input: UpdateUserInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await users.updateUser(id, updateUserSchema.parse(input), admin.id);
  });
}

export async function resetPasswordAction(id: string, input: ResetPasswordInput) {
  return mutate(async () => {
    const admin = await requireAdmin();
    await users.resetUserPassword(id, resetPasswordSchema.parse(input).password, admin.id);
  });
}
