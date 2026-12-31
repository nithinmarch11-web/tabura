import "server-only";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export interface SnapshotWarning {
  type: "SPACING" | "CONFLICT" | "SUPPLY";
  title: string;
  detail: string;
  medicationName: string;
}

export interface SnapshotMed {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  instructions: string | null;
  primaryTime: string;
  stockCount: number;
  lowStockAlert: number;
  isCritical: boolean;
}

export interface MedicationSnapshot {
  activeMeds: SnapshotMed[];
  warnings: SnapshotWarning[];
  adherencePct: number;
  dosesTaken: number;
  dosesTotal: number;
}

const DEFAULT_DOCTORS = [
  {
    name: "Dr. Ananya Menon",
    email: "ananya.menon@tabura.health",
    specialty: "Clinical Pharmacologist • MD, PharmD",
    clinicianCode: "#DR-402",
    status: "ONLINE",
    nextAvailableMin: 7,
  },
  {
    name: "Dr. Rajesh Nair",
    email: "rajesh.nair@tabura.health",
    specialty: "Internal Medicine • MBBS, MD",
    clinicianCode: "#DR-405",
    status: "ONLINE",
    nextAvailableMin: 12,
  },
  {
    name: "Dr. Priya Kulkarni",
    email: "priya.kulkarni@tabura.health",
    specialty: "Endocrinology & Thyroid • MD, DM",
    clinicianCode: "#DR-409",
    status: "BUSY",
    nextAvailableMin: 15,
  },
];

let seedPromise: Promise<void> | null = null;

export async function ensureDoctorsSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const existingCount = await prisma.doctor.count();
      if (existingCount >= DEFAULT_DOCTORS.length) return;

      const passwordHash = await bcrypt.hash("Doctor@123", 10);

      for (const doc of DEFAULT_DOCTORS) {
        const user = await prisma.user.upsert({
          where: { email: doc.email },
          update: { role: "DOCTOR", name: doc.name },
          create: {
            name: doc.name,
            email: doc.email,
            passwordHash,
            role: "DOCTOR",
          },
        });

        await prisma.doctor.upsert({
          where: { userId: user.id },
          update: {
            specialty: doc.specialty,
            clinicianCode: doc.clinicianCode,
          },
          create: {
            userId: user.id,
            specialty: doc.specialty,
            clinicianCode: doc.clinicianCode,
            status: doc.status,
            nextAvailableMin: doc.nextAvailableMin,
          },
        });
      }
    } finally {
      seedPromise = null;
    }
  })();
  return seedPromise;
}

export async function ensureDoctorProfileForUser(userId: string) {
  await ensureDoctorsSeeded();
  const existing = await prisma.doctor.findUnique({
    where: { userId },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (existing) return existing;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!user || user.role !== "DOCTOR") return null;

  const codeSuffix = user.id.slice(-3).toUpperCase();
  return prisma.doctor.create({
    data: {
      userId: user.id,
      specialty: "General Tele-Triage • MBBS, MD",
      clinicianCode: `#DR-${codeSuffix}`,
      status: "ONLINE",
      nextAvailableMin: 7,
    },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
}

function extractPrimaryTime(scheduleTimes: string): string {
  try {
    const parsed = JSON.parse(scheduleTimes);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return String(parsed[0]);
    }
  } catch {
    // Fallback if plain string
  }
  const match = scheduleTimes.match(/\b\d{1,2}:\d{2}\b/);
  return match ? match[0] : "08:00";
}

export async function buildMedicationSnapshot(
  userId: string
): Promise<MedicationSnapshot> {
  const meds = await prisma.medication.findMany({
    where: { userId, status: "ACTIVE" },
    orderBy: [{ isCritical: "desc" }, { createdAt: "asc" }],
  });

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const logs = await prisma.doseLog.findMany({
    where: { userId, scheduledAt: { gte: sevenDaysAgo } },
    select: { status: true },
  });

  const dosesTotal = logs.length;
  const dosesTaken = logs.filter((l) => l.status === "TAKEN").length;
  const adherencePct =
    dosesTotal > 0 ? Math.round((dosesTaken / dosesTotal) * 100) : 100;

  const activeMeds: SnapshotMed[] = meds.map((m) => ({
    id: m.id,
    name: m.name,
    dosage: m.dosage,
    frequency: m.frequency,
    instructions: m.instructions,
    primaryTime: extractPrimaryTime(m.scheduleTimes),
    stockCount: m.stockCount,
    lowStockAlert: m.lowStockAlert,
    isCritical: m.isCritical,
  }));

  const warnings: SnapshotWarning[] = [];
  const lowerNames = activeMeds.map((m) => m.name.toLowerCase());
  const joined = lowerNames.join(" | ");

  const hasThyroid = activeMeds.find((m) =>
    /thyronorm|eltroxin|levothyroxine/i.test(m.name)
  );
  if (hasThyroid) {
    const hasBlocker = /calcium|shelcal|iron|pantop|pan\b|antacid/i.test(joined);
    warnings.push({
      type: "SPACING",
      title: `Spacing Warning • ${hasThyroid.name}`,
      detail: hasBlocker
        ? `${hasThyroid.name} requires a 4-hour separation from calcium, iron, or antacids to preserve absorption.`
        : `${hasThyroid.name} should be taken on an empty stomach 30–60 min before breakfast, spaced from supplements.`,
      medicationName: hasThyroid.name,
    });
  }

  const nsaidMed = activeMeds.find((m) =>
    /ibuprofen|brufen|combiflam|diclofenac/i.test(m.name)
  );
  if (nsaidMed && /telma|amlodipine|ecosprin|aspirin|losartan/i.test(joined)) {
    warnings.push({
      type: "CONFLICT",
      title: `Conflict Alert • ${nsaidMed.name}`,
      detail:
        "NSAID painkillers can reduce blood-pressure medication effectiveness and increase gastric risk with blood thinners.",
      medicationName: nsaidMed.name,
    });
  }

  const analgesicMeds = activeMeds.filter((m) =>
    /dolo|paracetamol|crocin|calpol|saridon|combiflam/i.test(m.name)
  );
  if (analgesicMeds.length >= 2) {
    warnings.push({
      type: "CONFLICT",
      title: "Conflict Alert • Analgesic Overlap",
      detail: `${analgesicMeds.map((m) => m.name).join(" & ")} logged concurrently — verify safe daily analgesic limits.`,
      medicationName: analgesicMeds[0].name,
    });
  }

  for (const med of activeMeds) {
    if (med.stockCount <= med.lowStockAlert) {
      warnings.push({
        type: "SUPPLY",
        title: `Low Supply • ${med.name}`,
        detail: `Only ${med.stockCount} units remaining (alert threshold: ${med.lowStockAlert}). Consider refill review.`,
        medicationName: med.name,
      });
    }
  }

  return {
    activeMeds,
    warnings,
    adherencePct,
    dosesTaken,
    dosesTotal,
  };
}

export interface ExpressSlotOption {
  slotLabel: string;
  shortLabel: string;
  scheduledAtIso: string;
  durationMin: 5 | 10;
  waitSec: number;
}

function formatClock(date: Date): string {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function buildExpressSlots(nextAvailableMin: number): ExpressSlotOption[] {
  const now = Date.now();
  const baseMin = Math.max(2, nextAvailableMin);
  const offsets: Array<{ offsetMin: number; durationMin: 5 | 10 }> = [
    { offsetMin: baseMin, durationMin: 10 },
    { offsetMin: baseMin + 15, durationMin: 10 },
    { offsetMin: baseMin + 30, durationMin: 5 },
  ];

  return offsets.map(({ offsetMin, durationMin }) => {
    const start = new Date(now + offsetMin * 60 * 1000);
    const end = new Date(start.getTime() + durationMin * 60 * 1000);
    const startStr = formatClock(start);
    const endStr = formatClock(end);
    return {
      slotLabel: `${startStr} – ${endStr}`,
      shortLabel: `${startStr} (${durationMin}m)`,
      scheduledAtIso: start.toISOString(),
      durationMin,
      waitSec: Math.max(0, offsetMin * 60 - 120),
    };
  });
}
