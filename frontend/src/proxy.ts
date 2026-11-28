import { NextResponse, type NextRequest } from "next/server";
import { isAdminRole } from "@/lib/auth/permissions";
import { verifyHs256Jwt } from "@/lib/auth/server-auth";

/**
 * Next.js 16 server-side request proxy enforcing cryptographic session & RBAC checks.
 * Admin routes (/admin/*) ALWAYS require a valid signed JWT with an admin-portal role.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const sessionToken = request.cookies.get("gencut_session")?.value;

  if (pathname.startsWith("/admin")) {
    if (!sessionToken) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    const claims = await verifyHs256Jwt(sessionToken);
    if (!claims) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }

    if (!isAdminRole(claims.role)) {
      return NextResponse.redirect(new URL("/app", request.url));
    }

    return NextResponse.next();
  }

  const mockAuthEnabled = process.env.NEXT_PUBLIC_ENABLE_MOCK_AUTH !== "false";
  if (!mockAuthEnabled && pathname.startsWith("/app")) {
    if (!sessionToken || !(await verifyHs256Jwt(sessionToken))) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return NextResponse.redirect(loginUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/app/:path*", "/admin/:path*"],
};
