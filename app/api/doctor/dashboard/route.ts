import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ensureDoctorsSeeded, type MedicationSnapshot } from "@/lib/teleconsult";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.userId || session.role !== "DOCTOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureDoctorsSeeded();

    const doctor = await prisma.doctor.findUnique({
      where: { userId: session.userId },
      include: { user: { select: { id: true, name: true, email: true } } },
    });

    if (!doctor) {
      return NextResponse.json(
        { error: "Doctor profile not found." },
        { status: 404 }
      );
    }

    const consultations = await prisma.consultation.findMany({
      where: { doctorId: doctor.id },
      include: {
        patient: {
          select: { id: true, name: true, email: true, dob: true, bloodType: true },
        },
      },
      orderBy: { scheduledAt: "asc" },
    });

    const mapped = consultations.map((c) => {
      let warningSummary = "No Alerts";
      let warningType: "NONE" | "SPACING" | "CONFLICT" | "SUPPLY" = "NONE";
      let warningCount = 0;

      if (c.snapshotJson) {
        try {
          const parsed = JSON.parse(c.snapshotJson) as MedicationSnapshot;
          warningCount = parsed.warnings?.length ?? 0;
          if (warningCount > 0) {
            const first = parsed.warnings[0];
            warningType = first.type;
            warningSummary = `${warningCount} ${
              first.type === "CONFLICT"
                ? "Conflict Alert"
                : first.type === "SPACING"
                ? "Spacing Warning"
                : "Supply Alert"
            }`;
          }
        } catch {
          // ignore malformed JSON
        }
      }

      return {
        id: c.id,
        sessionCode: c.sessionCode,
        patientId: c.patient.id,
        patientName: c.patient.name,
        patientCode: c.patient.id.slice(-4).toUpperCase(),
        slotLabel: c.slotLabel,
        scheduledAt: c.scheduledAt.toISOString(),
        durationMin: c.durationMin,
        status: c.status,
        reason: c.reason || "Express regimen review",
        warningSummary,
        warningType,
        warningCount,
        jitsiRoom: c.jitsiRoom,
        assessmentNotes: c.assessmentNotes,
        followUpNotes: c.followUpNotes,
        startedAt: c.startedAt?.toISOString() ?? null,
        endedAt: c.endedAt?.toISOString() ?? null,
      };
    });

    const queue = mapped.filter(
      (c) => c.status === "UPCOMING" || c.status === "IN_PROGRESS"
    );
    const history = mapped
      .filter((c) => c.status === "COMPLETED" || c.status === "SKIPPED")
      .reverse();

    const completedWithDuration = history.filter(
      (c) => c.status === "COMPLETED" && c.startedAt && c.endedAt
    );
    const avgSec =
      completedWithDuration.length > 0
        ? Math.round(
            completedWithDuration.reduce((sum, c) => {
              return (
                sum +
                Math.max(
                  60,
                  (new Date(c.endedAt!).getTime() -
                    new Date(c.startedAt!).getTime()) /
                    1000
                )
              );
            }, 0) / completedWithDuration.length
          )
        : 0;

    const avgM = Math.floor(avgSec / 60);
    const avgS = avgSec % 60;

    return NextResponse.json({
      doctor: {
        id: doctor.id,
        name: doctor.user.name,
        email: doctor.user.email,
        specialty: doctor.specialty,
        clinicianCode: doctor.clinicianCode,
        status: doctor.status,
        nextAvailableMin: doctor.nextAvailableMin,
      },
      queue,
      history,
      kpis: {
        waitingCount: queue.length,
        waitingWithAlerts: queue.filter((q) => q.warningCount > 0).length,
        completedCount: history.filter((h) => h.status === "COMPLETED").length,
        conflictsResolved: history
          .filter((h) => h.status === "COMPLETED")
          .reduce((acc, h) => acc + Math.max(h.warningCount, 0), 0),
        avgDurationLabel:
          avgSec > 0
            ? `Avg. ${avgM}m ${String(avgS).padStart(2, "0")}s per call`
            : "5–10m express protocol",
      },
    });
  } catch (error) {
    console.error("[GET /api/doctor/dashboard]", error);
    return NextResponse.json(
      { error: "Failed to load doctor dashboard." },
      { status: 500 }
    );
  }
}
