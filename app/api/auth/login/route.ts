import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { createSession, type UserRole } from "@/lib/auth";
import { ensureDoctorsSeeded } from "@/lib/teleconsult";

export async function POST(req: NextRequest) {
  try {
    const { email, password, rememberMe, portal } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required." },
        { status: 400 }
      );
    }

    if (portal === "DOCTOR") {
      await ensureDoctorsSeeded();
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    const role = (user.role === "DOCTOR" ? "DOCTOR" : "PATIENT") as UserRole;
    if (portal === "DOCTOR" && role !== "DOCTOR") {
      return NextResponse.json(
        { error: "This account is not a registered clinician. Use the Patient Portal." },
        { status: 403 }
      );
    }

    await createSession(user.id, user.email, Boolean(rememberMe), role);

    return NextResponse.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role,
    });
  } catch (error) {
    console.error("[login]", error);
    return NextResponse.json(
      { error: "Something went wrong." },
      { status: 500 }
    );
  }
}
