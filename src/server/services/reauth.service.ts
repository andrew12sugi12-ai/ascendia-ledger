import { verify } from "otplib";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";

function normalize(token: string) {
  return token.replace(/\s/g, "");
}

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
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new Error("Session is no longer valid. Sign in again.");

  if (email.trim().toLowerCase() !== user.email.toLowerCase()) {
    throw new Error("Email, password, or authenticator code is incorrect.");
  }

  const passwordOk = await verifyPassword(password, user.passwordHash);
  if (!passwordOk) {
    throw new Error("Email, password, or authenticator code is incorrect.");
  }

  if (user.twoFactorEnabled && user.twoFactorSecret) {
    const code = normalize(token);
    if (!code) {
      throw new Error("Enter the current code from your authenticator app.");
    }
    const res = await verify({
      token: code,
      secret: user.twoFactorSecret,
      epochTolerance: 30,
    });
    if (!res.valid) {
      throw new Error("Email, password, or authenticator code is incorrect.");
    }
  }
}
