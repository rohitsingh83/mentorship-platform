import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Route protection: pages under /dashboard and /session need a login.
// This only checks that a login cookie exists (fast, at the edge). The server
// still verifies the actual token on every API call and socket connection.
export function proxy(request: NextRequest) {
  const loggedIn = request.cookies
    .getAll()
    .some((c) => c.name === "mp_token" || (c.name.startsWith("sb-") && c.name.includes("auth-token")));
  if (loggedIn) return NextResponse.next();
  const url = new URL("/login", request.url);
  url.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/dashboard/:path*", "/session/:path*"],
};
