import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
    const session = await getSession();
    if (!session?.userId) {
        return NextResponse.json({ user: null }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
            id: true,
            name: true,
            email: true,
            role: true,
            doctorProfile: {
                select: {
                    id: true,
                    specialty: true,
                    clinicianCode: true,
                    status: true,
                    nextAvailableMin: true,
                },
            },
        },
    });

    return NextResponse.json({ user });
}