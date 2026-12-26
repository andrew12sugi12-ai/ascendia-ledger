import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { UserError } from "@/server/errors";
import { isCodeValid } from "@/server/services/twofactor.service";

// Re-verify a signed-in user's own credentials for a high-risk action (e.g.
// wiping all data). Confirms the typed email belongs to this user, the password
// matches, and — when the account has an authenticator enrolled — a current
// TOTP code is supplied and valid. Throws a user-facing message on any mismatch.
// This is deliberately strict: it never reveals which factor failed beyond what
// the user needs to retry.
export async function reauthenticate(
  userId: string,
  email: string,
  password: string,
  token: string
) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const secret = user.twoFactorEnabled ? user.twoFactorSecret : null;
  if (secret && !token.trim()) {
    throw new UserError(
      "Enter the current code from your authenticator app.",
      "Isi kode terbaru dari aplikasi authenticator Anda."
    );
  }
  const matches =
    email.trim().toLowerCase() === user.email.toLowerCase() &&
    (await verifyPassword(password, user.passwordHash)) &&
    (!secret || (await isCodeValid(token, secret)));
  if (!matches) {
    throw new UserError(
      "Email, password, or authenticator code is incorrect.",
      "Email, kata sandi, atau kode authenticator salah."
    );
  }
}
