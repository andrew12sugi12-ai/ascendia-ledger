import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import type { CreateUserInput, UpdateUserInput } from "@/lib/validation/user";
import { UserError } from "@/server/errors";
import { logAudit } from "@/server/services/audit.service";

export async function listUsers() {
  return prisma.user.findMany({ orderBy: { createdAt: "asc" } });
}

/** A login by its email address. Nobody remembers how they capitalized it. */
export async function findUserByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email.trim(), mode: "insensitive" } },
  });
}

async function assertEmailFree(email: string, ownId?: string) {
  const other = await findUserByEmail(email);
  if (other && other.id !== ownId) {
    throw new UserError(
      "Another user already signs in with this email.",
      "Email ini sudah dipakai pengguna lain."
    );
  }
}

export async function createUser({ password, ...input }: CreateUserInput, adminId: string) {
  await assertEmailFree(input.email);
  const user = await prisma.user.create({
    data: { ...input, passwordHash: await hashPassword(password) },
  });
  await logAudit("CREATE_USER", { id: user.id, email: user.email, role: user.role }, adminId);
}

export async function updateUser(id: string, input: UpdateUserInput, adminId: string) {
  if (id === adminId && (input.role !== "ADMIN" || !input.isActive)) {
    throw new UserError(
      "You can't take away your own admin access or switch off your own account.",
      "Anda tidak bisa mencabut akses admin atau menonaktifkan akun Anda sendiri."
    );
  }
  await assertEmailFree(input.email, id);
  await prisma.user.update({ where: { id }, data: input });
  await logAudit("UPDATE_USER", { id, ...input }, adminId);
}

export async function resetUserPassword(id: string, newPassword: string, adminId: string) {
  const user = await prisma.user.update({
    where: { id },
    data: {
      passwordHash: await hashPassword(newPassword),
      // Too many wrong tries locks a login. The new password must work right away.
      failedLoginCount: 0,
      lockedUntil: null,
    },
  });
  await logAudit("RESET_PASSWORD", { id, email: user.email }, adminId);
}
