import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";

const { auth } = NextAuth(authConfig);

// Paths a WAREHOUSE user may reach. Everything else is accounting/sales and is
// walled off from them at the route — not just hidden in the sidebar — so typing
// a URL can't get around it.
const WAREHOUSE_ALLOWED = ["/warehouse", "/security", "/login"];
const SALESMAN_ALLOWED = ["/salesman", "/communication", "/security", "/login"];

function pathAllowed(allowed: string[], pathname: string) {
  return allowed.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export default auth((req) => {
  const isLoggedIn = !!req.auth;
  const { pathname } = req.nextUrl;
  const isLoginPage = pathname.startsWith("/login");
  const role = req.auth?.user?.role;

  if (!isLoggedIn && !isLoginPage) {
    const loginUrl = new URL("/login", req.nextUrl.origin);
    loginUrl.searchParams.set("callbackUrl", pathname);
    return NextResponse.redirect(loginUrl);
  }

  const roleHome =
    role === "WAREHOUSE" ? "/warehouse" : role === "SALESMAN" ? "/salesman" : "/dashboard";

  if (isLoggedIn && isLoginPage) {
    return NextResponse.redirect(new URL(roleHome, req.nextUrl.origin));
  }

  // Warehouse and salesman staff are each confined to their own area (plus their
  // security page). Accounting is walled off at the route, not just the nav.
  if (isLoggedIn && role === "WAREHOUSE" && !pathAllowed(WAREHOUSE_ALLOWED, pathname)) {
    return NextResponse.redirect(new URL("/warehouse", req.nextUrl.origin));
  }
  if (isLoggedIn && role === "SALESMAN" && !pathAllowed(SALESMAN_ALLOWED, pathname)) {
    return NextResponse.redirect(new URL("/salesman", req.nextUrl.origin));
  }

  // Bookkeepers have full accounting access EXCEPT the monthly reports, which are
  // walled off at the route (not just hidden in the nav).
  if (
    isLoggedIn &&
    role === "BOOKKEEPER" &&
    (pathname === "/reports/monthly" || pathname.startsWith("/reports/monthly/"))
  ) {
    return NextResponse.redirect(new URL("/dashboard", req.nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!api/auth|api/whatsapp|api/doc|privacy|_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
