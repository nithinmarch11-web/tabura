import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildDailyDoseSlots } from "@/lib/dose-schedule";

export async function GET() {
    const session = await getSession();
    if (!session?.userId) {
        return NextResponse.json({ dueDoses: [] }, { status: 401 });
    }

    const [user, medications] = await Promise.all([
        prisma.user.findUnique({
            where: { id: session.userId },
            select: {
                pushEnabled: true,
                chimeType: true,
                leadTime: true,
            },
        }),
        prisma.medication.findMany({
            where: { userId: session.userId },
            include: {
                doseLogs: {
                    orderBy: { scheduledAt: "desc" },
                },
                refills: {
                    orderBy: { requestedAt: "desc" },
                },
            },
        }),
    ]);

    if (!user || !user.pushEnabled) {
        return NextResponse.json({ dueDoses: [], settings: user });
    }

    const now = new Date();
    const leadMinutes = Math.max(0, Number.parseInt(user.leadTime || "15", 10) || 15);
    const windowEnd = new Date(now.getTime() + leadMinutes * 60 * 1000);
    const overdueCutoff = new Date(now.getTime() - 60 * 60 * 1000); // within last 60 mins

    const todaySlots = buildDailyDoseSlots(medications, now);

    const dueDoses = todaySlots
        .filter((slot) => {
            if (slot.status !== "PENDING" && slot.status !== "SNOOZED") return false;
            return slot.scheduledAt >= overdueCutoff && slot.scheduledAt <= windowEnd;
        })
        .map((slot) => ({
            slotKey: slot.slotKey,
            medicationId: slot.medicationId,
            doseLogId: slot.doseLogId,
            name: slot.name,
            dosage: slot.dosage,
            timeLabel: slot.timeLabel,
            instructions: slot.instructions,
            scheduledAt: slot.scheduledAt.toISOString(),
            isCritical: slot.isCritical,
        }));

    return NextResponse.json({
        dueDoses,
        settings: {
            chimeType: user.chimeType,
            leadTime: user.leadTime,
        },
    });
}