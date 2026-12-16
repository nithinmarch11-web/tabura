"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export type DoseStatus = "PENDING" | "TAKEN" | "MISSED" | "SKIPPED";

export interface AddMedicationInput {
  name: string;
  dosage: string;
  frequency: string;
  scheduleTimes: string | string[];
  instructions?: string | null;
  stockCount?: number;
  lowStockAlert?: number;
  isCritical?: boolean;
  condition?: string | null;
  durationDays?: number | null;
}

export interface ArchiveCourseInput {
  medicationId: string;
  condition?: string;
  outcomeNotes?: string;
}

export interface LogDoseInput {
  medicationId: string;
  doseLogId?: string;
  scheduledAt?: Date | string;
  takenAt?: Date | string | null;
  status?: DoseStatus;
}

const VALID_DOSE_STATUSES: ReadonlySet<DoseStatus> = new Set([
  "PENDING",
  "TAKEN",
  "MISSED",
  "SKIPPED",
]);

async function requireUserId(): Promise<string> {
  const session = await getSession();
  if (!session?.userId) {
    throw new Error("Unauthorized");
  }
  return session.userId;
}

function revalidateMedicationPaths() {
  revalidatePath("/");
  revalidatePath("/medications");
  revalidatePath("/history");
  revalidatePath("/schedule");
  revalidatePath("/adherence");
  revalidatePath("/refills");
}

function normalizeScheduleTimes(raw: string | string[]): string {
  if (Array.isArray(raw)) {
    const cleaned = raw.map((t) => t.trim()).filter(Boolean);
    return JSON.stringify(cleaned);
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return JSON.stringify([]);
  }

  try {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      return JSON.stringify(parsed.map((item) => String(item).trim()).filter(Boolean));
    }
  } catch {
    // Fall back to comma-separated or single time string
  }

  const parts = trimmed
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return JSON.stringify(parts);
}

function parseOptionalPositiveInt(value: unknown): number | null {
  if (value === undefined || value === null || value === "") return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
}

function parseAddMedicationInput(input: AddMedicationInput | FormData): AddMedicationInput {
  if (!(input instanceof FormData)) {
    return input;
  }

  const scheduleTimesValues = input.getAll("scheduleTimes").map(String);
  const scheduleTimes =
    scheduleTimesValues.length > 1
      ? scheduleTimesValues
      : String(input.get("scheduleTimes") ?? "");

  const stockRaw = input.get("stockCount");
  const alertRaw = input.get("lowStockAlert");
  const criticalRaw = input.get("isCritical");

  return {
    name: String(input.get("name") ?? ""),
    dosage: String(input.get("dosage") ?? ""),
    frequency: String(input.get("frequency") ?? ""),
    scheduleTimes,
    instructions: input.get("instructions") ? String(input.get("instructions")) : null,
    stockCount: stockRaw !== null && stockRaw !== "" ? Number(stockRaw) : undefined,
    lowStockAlert: alertRaw !== null && alertRaw !== "" ? Number(alertRaw) : undefined,
    isCritical: criticalRaw === "true" || criticalRaw === "on",
    condition: input.get("condition") ? String(input.get("condition")) : null,
    durationDays: parseOptionalPositiveInt(input.get("durationDays")),
  };
}

function parseNonNegativeInt(value: number | undefined, fallback: number): number {
  if (value === undefined || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

function parseDate(value: Date | string | undefined | null): Date | undefined {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid date value.");
  }
  return date;
}

export async function getMedications() {
  const userId = await requireUserId();

  return prisma.medication.findMany({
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
  });
}

export async function addMedication(input: AddMedicationInput | FormData) {
  const userId = await requireUserId();
  const data = parseAddMedicationInput(input);

  const name = data.name.trim();
  const dosage = data.dosage.trim();
  const frequency = data.frequency.trim();

  if (!name || !dosage || !frequency) {
    throw new Error("Name, dosage, and frequency are required.");
  }

  const medication = await prisma.medication.create({
    data: {
      userId,
      name,
      dosage,
      frequency,
      scheduleTimes: normalizeScheduleTimes(data.scheduleTimes ?? []),
      instructions: data.instructions?.trim() || null,
      stockCount: parseNonNegativeInt(data.stockCount, 30),
      lowStockAlert: parseNonNegativeInt(data.lowStockAlert, 5),
      isCritical: Boolean(data.isCritical),
      status: "ACTIVE",
      condition: data.condition?.trim() || null,
      durationDays: parseOptionalPositiveInt(data.durationDays),
    },
  });

  revalidateMedicationPaths();
  return medication;
}

export async function archiveMedicationCourse(input: ArchiveCourseInput) {
  const userId = await requireUserId();
  const id = input.medicationId.trim();

  if (!id) {
    throw new Error("Medication ID is required.");
  }

  const existing = await prisma.medication.findFirst({
    where: { id, userId },
    select: { id: true, condition: true },
  });

  if (!existing) {
    throw new Error("Medication not found.");
  }

  const updated = await prisma.medication.update({
    where: { id: existing.id },
    data: {
      status: "COMPLETED",
      condition: input.condition?.trim() || existing.condition || null,
      outcomeNotes: input.outcomeNotes?.trim() || null,
      endedAt: new Date(),
    },
  });

  revalidateMedicationPaths();
  return updated;
}

export async function reactivateMedicationCourse(medicationId: string) {
  const userId = await requireUserId();
  const id = medicationId.trim();

  const existing = await prisma.medication.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Medication not found.");
  }

  const updated = await prisma.medication.update({
    where: { id: existing.id },
    data: {
      status: "ACTIVE",
      endedAt: null,
    },
  });

  revalidateMedicationPaths();
  return updated;
}

export async function deleteMedication(medicationId: string) {
  const userId = await requireUserId();
  const id = medicationId.trim();

  if (!id) {
    throw new Error("Medication ID is required.");
  }

  const existing = await prisma.medication.findFirst({
    where: { id, userId },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Medication not found.");
  }

  await prisma.medication.delete({
    where: { id: existing.id },
  });

  revalidateMedicationPaths();
  return { success: true, id: existing.id };
}

export async function logDose(input: LogDoseInput) {
  const userId = await requireUserId();
  const status: DoseStatus = input.status ?? "TAKEN";

  if (!VALID_DOSE_STATUSES.has(status)) {
    throw new Error(`Invalid dose status: ${status}`);
  }

  const scheduledDate = parseDate(input.scheduledAt);
  const takenDate =
    input.takenAt === null
      ? null
      : (parseDate(input.takenAt) ?? (status === "TAKEN" ? new Date() : null));

  const result = await prisma.$transaction(async (tx) => {
    const medication = await tx.medication.findFirst({
      where: { id: input.medicationId, userId },
    });

    if (!medication) {
      throw new Error("Medication not found.");
    }

    const existingLog = input.doseLogId
      ? await tx.doseLog.findFirst({
        where: { id: input.doseLogId, userId, medicationId: medication.id },
      })
      : scheduledDate
        ? await tx.doseLog.findFirst({
          where: { userId, medicationId: medication.id, scheduledAt: scheduledDate },
        })
        : null;

    if (input.doseLogId && !existingLog) {
      throw new Error("Dose log not found.");
    }

    const doseLog = existingLog
      ? await tx.doseLog.update({
        where: { id: existingLog.id },
        data: {
          status,
          takenAt: status === "TAKEN" ? takenDate : null,
          ...(scheduledDate ? { scheduledAt: scheduledDate } : {}),
        },
      })
      : await tx.doseLog.create({
        data: {
          userId,
          medicationId: medication.id,
          scheduledAt: scheduledDate ?? new Date(),
          takenAt: status === "TAKEN" ? takenDate : null,
          status,
        },
      });

    const shouldDecrement =
      status === "TAKEN" &&
      existingLog?.status !== "TAKEN" &&
      medication.stockCount > 0;

    const updatedMedication = shouldDecrement
      ? await tx.medication.update({
        where: { id: medication.id },
        data: { stockCount: { decrement: 1 } },
      })
      : medication;

    return { doseLog, medication: updatedMedication };
  });

  revalidateMedicationPaths();
  return result;
}