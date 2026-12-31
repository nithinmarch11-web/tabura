import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { createSession, type UserRole } from "@/lib/auth";

export async function POST(req: NextRequest) {
  try {
    const { name, email, password, role, specialty, clinicianCode } =
      await req.json();

    if (!name || !email || !password) {
      return NextResponse.json(
        { error: "All fields are required." },
        { status: 400 }
      );
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedName = String(name).trim();

    if (password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const accountRole: UserRole = role === "DOCTOR" ? "DOCTOR" : "PATIENT";
    const normalizedSpecialty =
      typeof specialty === "string" ? specialty.trim() : "";
    const normalizedCode =
      typeof clinicianCode === "string" ? clinicianCode.trim().toUpperCase() : "";

    if (accountRole === "DOCTOR" && (!normalizedSpecialty || !normalizedCode)) {
      return NextResponse.json(
        {
          error:
            "Specialty and clinician registration code are required for Doctor accounts.",
        },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name: normalizedName,
          email: normalizedEmail,
          passwordHash,
          role: accountRole,
        },
      });

      if (accountRole === "DOCTOR") {
        await tx.doctor.create({
          data: {
            userId: createdUser.id,
            specialty: normalizedSpecialty,
            clinicianCode: normalizedCode,
            status: "ONLINE",
            nextAvailableMin: 5,
          },
        });
      }

      return createdUser;
    });

    await createSession(user.id, user.email, false, accountRole);

    return NextResponse.json(
      {
        id: user.id,
        name: user.name,
        email: user.email,
        role: accountRole,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[signup]", error);
    return NextResponse.json(
      { error: "Something went wrong." },
      { status: 500 }
    );
  }
}