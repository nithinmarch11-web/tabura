import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export async function POST(req: NextRequest) {
    try {
        const { token, password } = await req.json();

        if (!token || !password || typeof password !== "string" || password.length < 6) {
            return NextResponse.json(
                { error: "A valid token and a password of at least 6 characters are required." },
                { status: 400 }
            );
        }

        const record = await prisma.passwordResetToken.findUnique({ where: { token } });

        if (!record || record.expiresAt < new Date()) {
            return NextResponse.json(
                { error: "This reset link is invalid or has expired." },
                { status: 400 }
            );
        }

        const passwordHash = await bcrypt.hash(password, 10);

        await prisma.user.update({
            where: { email: record.email },
            data: { passwordHash },
        });

        await prisma.passwordResetToken.delete({ where: { id: record.id } });

        return NextResponse.json({ message: "Password updated successfully." });
    } catch (error) {
        console.error("[reset-password]", error);
        return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
    }
}