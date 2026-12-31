import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const SECRET = new TextEncoder().encode(
  process.env.JWT_SECRET ?? "tabura-serene-pulse-secret-key-2026"
);

export type UserRole = "PATIENT" | "DOCTOR";

export async function createSession(
  userId: string,
  email: string,
  rememberMe: boolean,
  role: UserRole = "PATIENT"
) {
  const token = await new SignJWT({ userId, email, role })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(rememberMe ? "30d" : "12h")
    .sign(SECRET);

  const cookieStore = await cookies();
  cookieStore.set("session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    ...(rememberMe
      ? { expires: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000) }
      : {}),
    sameSite: "lax",
    path: "/",
  });
}

export async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    const typed = payload as { userId: string; email: string; role?: UserRole };
    return {
      userId: typed.userId,
      email: typed.email,
      role: typed.role ?? ("PATIENT" as UserRole),
    };
  } catch {
    return null;
  }
}

export async function destroySession() {
  const cookieStore = await cookies();
  cookieStore.set("session", "", { maxAge: 0, path: "/" });
}
