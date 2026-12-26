import type { NextAuthConfig } from "next-auth";
import type { Role } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";

export const authConfig = {
  trustHost: true,
  // Shorter sessions for a finance app: a stale browser on a shared PC
  // should not stay logged in for weeks. 1 day, refreshed on activity.
  session: { strategy: "jwt", maxAge: 60 * 60 * 24, updateAge: 60 * 60 },
  pages: { signIn: "/login" },
  providers: [],
  callbacks: {
    // Runs on every request, so that switching a login off or giving it another
    // role counts right away, not when the session happens to end.
    async jwt({ token, user }) {
      if (user) token.id = user.id;
      const current = await prisma.user
        .findUnique({
          where: { id: token.id as string },
          select: { name: true, role: true, isActive: true },
        })
        // While the database is away nothing works, but nobody needs to sign in again.
        .catch(() => undefined);
      if (current === undefined) return token;
      if (!current?.isActive) return null; // signed out
      token.name = current.name;
      token.role = current.role;
      return token;
    },
    session({ session, token }) {
      session.user.id = token.id as string;
      session.user.role = token.role as Role;
      return session;
    },
  },
} satisfies NextAuthConfig;
