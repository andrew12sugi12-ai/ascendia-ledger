import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { authConfig } from "@/auth.config";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { isCodeValid } from "@/server/services/twofactor.service";
import { findUserByEmail } from "@/server/services/users.service";

// Brute-force protection: after MAX_ATTEMPTS wrong tries the account is locked
// for LOCK_MINUTES. Getting in clears the counter.
const MAX_ATTEMPTS = 8;
const LOCK_MINUTES = 15;

async function countWrongTry(user: { id: string; failedLoginCount: number }) {
  const attempts = user.failedLoginCount + 1;
  const lock = attempts >= MAX_ATTEMPTS;
  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: attempts,
      lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
    },
  });
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        token: { label: "Authenticator code", type: "text" },
      },
      authorize: async (credentials) => {
        const { email, password, token } = credentials;
        if (typeof email !== "string" || typeof password !== "string") return null;

        const user = await findUserByEmail(email);
        if (!user?.isActive) return null;
        if (user.lockedUntil && user.lockedUntil > new Date()) return null;

        if (!(await verifyPassword(password, user.passwordHash))) {
          await countWrongTry(user);
          return null;
        }

        // Password is correct. If this account has 2FA on, the authenticator
        // code must also match before we let them in.
        if (user.twoFactorEnabled && user.twoFactorSecret) {
          const code = typeof token === "string" ? token.trim() : "";
          if (!code) return null; // forgotten, not guessed
          if (!(await isCodeValid(code, user.twoFactorSecret))) {
            await countWrongTry(user);
            return null;
          }
        }

        if (user.failedLoginCount > 0 || user.lockedUntil) {
          await prisma.user.update({
            where: { id: user.id },
            data: { failedLoginCount: 0, lockedUntil: null },
          });
        }
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
});
