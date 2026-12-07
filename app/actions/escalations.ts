"use server";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import { buildDailyDoseSlots } from "@/lib/dose-schedule";

export interface EscalatedCriticalDose {
    slotKey: string;
    doseLogId: string;
    medicationId: string;
    medicationName: string;
    dosage: string;
    instructions: string;
    scheduledAt: string;
    timeLabel: string;
    minutesOverdue: number;
    escalatedAt: string;
    caregiverName: string | null;
    caregiverEmail: string | null;
    emergencyContact: string | null;
}

const GRACE_WINDOW_MINUTES = 30;

/**
 * Checks today's scheduled doses for critical medications >30 minutes overdue,
 * records `escalatedAt` in SQLite, and returns active escalations for the Dashboard banner.
 */
export async function checkAndEscalateCriticalDoses(): Promise<EscalatedCriticalDose[]> {
    const session = await getSession();
    if (!session?.userId) {
        return [];
    }

    const userId = session.userId;

    const [user, medications] = await Promise.all([
        prisma.user.findUnique({
            where: { id: userId },
            select: {
                caregiverName: true,
                caregiverEmail: true,
                emergencyContact: true,
            },
        }),
        prisma.medication.findMany({
            where: { userId },
            include: {
                doseLogs: {
                    orderBy: { scheduledAt: "desc" },
                },
                refills: {
                    orderBy: { requestedAt: "desc" },
                },
            },
            orderBy: { createdAt: "desc" },
        }),
    ]);

    if (!user) return [];

    const now = new Date();
    const graceCutoffMs = now.getTime() - GRACE_WINDOW_MINUTES * 60 * 1000;
    const todaySlots = buildDailyDoseSlots(medications, now);

    const overdueCriticalSlots = todaySlots.filter(
        (slot) =>
            slot.isCritical &&
            (slot.status === "PENDING" || slot.status === "SNOOZED") &&
            slot.scheduledAt.getTime() <= graceCutoffMs
    );

    const escalations: EscalatedCriticalDose[] = [];

    for (const slot of overdueCriticalSlots) {
        let existingLog = slot.doseLogId
            ? await prisma.doseLog.findFirst({
                where: { id: slot.doseLogId, userId },
            })
            : await prisma.doseLog.findFirst({
                where: {
                    userId,
                    medicationId: slot.medicationId,
                    scheduledAt: slot.scheduledAt,
                },
            });

        if (!existingLog) {
            existingLog = await prisma.doseLog.create({
                data: {
                    userId,
                    medicationId: slot.medicationId,
                    scheduledAt: slot.scheduledAt,
                    status: "PENDING",
                    escalatedAt: now,
                },
            });
        } else if (!existingLog.escalatedAt) {
            existingLog = await prisma.doseLog.update({
                where: { id: existingLog.id },
                data: { escalatedAt: now },
            });
        }

        const minutesOverdue = Math.max(
            GRACE_WINDOW_MINUTES,
            Math.floor((now.getTime() - slot.scheduledAt.getTime()) / 60000)
        );

        escalations.push({
            slotKey: slot.slotKey,
            doseLogId: existingLog.id,
            medicationId: slot.medicationId,
            medicationName: slot.name,
            dosage: slot.dosage,
            instructions: slot.instructions,
            scheduledAt: slot.scheduledAt.toISOString(),
            timeLabel: slot.timeLabel,
            minutesOverdue,
            escalatedAt: (existingLog.escalatedAt ?? now).toISOString(),
            caregiverName: user.caregiverName ?? null,
            caregiverEmail: user.caregiverEmail ?? null,
            emergencyContact: user.emergencyContact ?? null,
        });
    }

    return escalations;
}