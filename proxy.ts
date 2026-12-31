import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? "tabura-serene-pulse-secret-key-2026"
);

const AUTH_ROUTES = ["/login", "/signup", "/doctor/login"];

async function verifyToken(token: string | undefined) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    const typed = payload as { userId: string; email: string; role?: "PATIENT" | "DOCTOR" };
    return {
      userId: typed.userId,
      email: typed.email,
      role: typed.role ?? "PATIENT",
    };
  } catch {
    return null;
  }
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Skip API routes, _next internal paths, and static files
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next/") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get("session")?.value;
  const session = await verifyToken(token);
  const isAuthenticated = !!session;
  const isAuthRoute = AUTH_ROUTES.includes(pathname);
  const isDoctorRoute = pathname === "/doctor" || pathname.startsWith("/doctor/");
  const isDoctorLogin = pathname === "/doctor/login";

  // Unauthenticated user trying to access a protected route
  if (!isAuthenticated && !isAuthRoute) {
    return NextResponse.redirect(
      new URL(isDoctorRoute ? "/doctor/login" : "/login", req.url)
    );
  }

  if (isAuthenticated) {
    if (session.role === "DOCTOR") {
      if (isAuthRoute || !isDoctorRoute) {
        return NextResponse.redirect(new URL("/doctor/dashboard", req.url));
      }
    } else {
      // PATIENT role
      if (pathname === "/login" || pathname === "/signup") {
        return NextResponse.redirect(new URL("/", req.url));
      }
      if (isDoctorRoute && !isDoctorLogin) {
        return NextResponse.redirect(new URL("/", req.url));
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
