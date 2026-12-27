import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import type { Role } from "@/generated/prisma";

const { auth } = NextAuth(authConfig);

const HOME: Record<Role, string> = {
  ADMIN: "/dashboard",
  BOOKKEEPER: "/dashboard",
  WAREHOUSE: "/warehouse",
  SALESMAN: "/salesman",
};

// The only paths these roles may reach. Everything else is accounting/sales and is
// walled off from them at the route — not just hidden in the sidebar — so typing
// a URL can't get around it. (A claim's receipt is served to its owner only; the
// route checks that.)
const ONLY: Partial<Record<Role, string[]>> = {
  WAREHOUSE: [
    "/warehouse",
    "/security",
    "/api/attachments/expense-requests",
    "/api/attachments/deliveries",
  ],
  SALESMAN: ["/salesman", "/communication", "/security", "/api/attachments/expense-requests"],
};
// Bookkeepers have full accounting access EXCEPT the monthly reports.
const NEVER: Partial<Record<Role, string[]>> = { BOOKKEEPER: ["/reports/monthly"] };

const isUnder = (paths: string[], pathname: string) =>
  paths.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export default auth((req) => {
  const { pathname, search, origin } = req.nextUrl;
  const isLogin = isUnder(["/login"], pathname);
  const role = req.auth?.user.role;

  if (!role) {
    if (isLogin) return NextResponse.next();
    const login = new URL("/login", origin);
    login.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(login);
  }
  const allowed =
    !isLogin &&
    (!ONLY[role] || isUnder(ONLY[role], pathname)) &&
    !isUnder(NEVER[role] ?? [], pathname);
  return allowed ? NextResponse.next() : NextResponse.redirect(new URL(HOME[role], origin));
});

// A phone fetches the app's name and icon without signing in, so those are open.
export const config = {
  matcher: ["/((?!api/auth|api/whatsapp|api/doc|privacy|_next/static|_next/image|favicon.ico|icon.svg|apple-icon|app-icon|manifest.webmanifest).*)"],
};
