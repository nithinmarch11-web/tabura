"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export async function getUserSettings() {
    const session = await getSession();
    if (!session?.userId) return null;

    const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
            id: true,
            name: true,
            email: true,
            dob: true,
            bloodType: true,
            emergencyContact: true,
            caregiverName: true,
            caregiverEmail: true,
            pushEnabled: true,
            smsEnabled: true,
            chimeType: true,
            leadTime: true,
        },
    });

    return user;
}

export async function updateUserSettings(data: {
    name: string;
    dob: string;
    bloodType: string;
    emergencyContact: string;
    caregiverName?: string;
    caregiverEmail?: string;
    pushEnabled: boolean;
    smsEnabled: boolean;
    chimeType: string;
    leadTime: string;
}) {
    const session = await getSession();
    if (!session?.userId) {
        throw new Error("Unauthorized");
    }

    await prisma.user.update({
        where: { id: session.userId },
        data: {
            name: data.name,
            dob: data.dob || null,
            bloodType: data.bloodType || null,
            emergencyContact: data.emergencyContact || null,
            caregiverName: data.caregiverName || null,
            caregiverEmail: data.caregiverEmail || null,
            pushEnabled: data.pushEnabled,
            smsEnabled: data.smsEnabled,
            chimeType: data.chimeType,
            leadTime: data.leadTime,
        },
    });

    revalidatePath("/settings");
    revalidatePath("/");
    return { success: true };
}