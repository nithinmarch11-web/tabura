import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  buildExpressSlots,
  buildMedicationSnapshot,
  ensureDoctorProfileForUser,
  ensureDoctorsSeeded,
  type MedicationSnapshot,
} from "@/lib/teleconsult";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureDoctorsSeeded();

    if (session.role === "DOCTOR") {
      const doctor = await ensureDoctorProfileForUser(session.userId);
      if (!doctor) {
        return NextResponse.json(
          { error: "Doctor profile not found." },
          { status: 404 }
        );
      }

      const queueOnly = req.nextUrl.searchParams.get("queue") === "1";
      const allConsults = await prisma.consultation.findMany({
        where: { doctorId: doctor.id },
        include: {
          patient: {
            select: {
              id: true,
              name: true,
              email: true,
              dob: true,
              bloodType: true,
            },
          },
        },
        orderBy: { scheduledAt: "asc" },
      });

      const mapped = allConsults.map((c) => {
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
        .filter(
          (c) =>
            c.status === "COMPLETED" ||
            c.status === "SKIPPED" ||
            c.status === "CANCELLED"
        )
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
        role: "DOCTOR",
        doctor: {
          id: doctor.id,
          name: doctor.user.name,
          email: doctor.user.email,
          specialty: doctor.specialty,
          clinicianCode: doctor.clinicianCode,
          status: doctor.status,
          nextAvailableMin: doctor.nextAvailableMin,
        },
        consultations: queueOnly ? queue : mapped,
        queue,
        history,
        kpis: {
          waitingCount: queue.length,
          waitingWithAlerts: queue.filter((q) => q.warningCount > 0).length,
          completedCount: history.filter((h) => h.status === "COMPLETED")
            .length,
          conflictsResolved: history
            .filter((h) => h.status === "COMPLETED")
            .reduce((acc, h) => acc + Math.max(h.warningCount, 0), 0),
          avgDurationLabel:
            avgSec > 0
              ? `Avg. ${avgM}m ${String(avgS).padStart(2, "0")}s per call`
              : "5–10m express protocol",
        },
      });
    }

    // PATIENT role
    const [doctorsRaw, consultationsRaw, snapshot] = await Promise.all([
      prisma.doctor.findMany({
        include: {
          user: { select: { id: true, name: true, email: true } },
        },
        orderBy: { nextAvailableMin: "asc" },
      }),
      prisma.consultation.findMany({
        where: { patientId: session.userId },
        include: {
          doctor: {
            include: { user: { select: { name: true } } },
          },
        },
        orderBy: { scheduledAt: "desc" },
      }),
      buildMedicationSnapshot(session.userId),
    ]);

    const doctors = doctorsRaw.map((doc) => ({
      id: doc.id,
      name: doc.user.name,
      specialty: doc.specialty,
      clinicianCode: doc.clinicianCode,
      status: doc.status,
      nextAvailableMin: doc.nextAvailableMin,
      slots: buildExpressSlots(doc.nextAvailableMin),
    }));

    const consultations = consultationsRaw.map((c) => ({
      id: c.id,
      sessionCode: c.sessionCode,
      doctorId: c.doctorId,
      doctorName: c.doctor.user.name,
      doctorSpecialty: c.doctor.specialty,
      slotLabel: c.slotLabel,
      scheduledAt: c.scheduledAt.toISOString(),
      durationMin: c.durationMin,
      status: c.status,
      reason: c.reason,
      attachSnapshot: c.attachSnapshot,
      jitsiRoom: c.jitsiRoom,
      assessmentNotes: c.assessmentNotes,
      followUpNotes: c.followUpNotes,
      startedAt: c.startedAt?.toISOString() ?? null,
      endedAt: c.endedAt?.toISOString() ?? null,
    }));

    return NextResponse.json({
      role: "PATIENT",
      doctors,
      consultations,
      snapshot,
    });
  } catch (error) {
    console.error("[GET /api/consultations]", error);
    return NextResponse.json(
      { error: "Failed to load consultations." },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (session.role === "DOCTOR") {
      return NextResponse.json(
        { error: "Only patients can book consultations." },
        { status: 403 }
      );
    }

    const body = await req.json();
    const doctorId = String(body?.doctorId ?? "").trim();
    const slotLabel = String(body?.slotLabel ?? "").trim();
    const scheduledAtIso = String(body?.scheduledAtIso ?? "").trim();
    const durationMin = Number(body?.durationMin) === 5 ? 5 : 10;
    const reason = body?.reason ? String(body.reason).trim() : null;
    const attachSnapshot = Boolean(body?.attachSnapshot ?? true);

    if (!doctorId || !slotLabel) {
      return NextResponse.json(
        { error: "Doctor and express slot are required." },
        { status: 400 }
      );
    }

    const doctor = await prisma.doctor.findUnique({
      where: { id: doctorId },
      include: { user: { select: { name: true } } },
    });
    if (!doctor) {
      return NextResponse.json(
        { error: "Clinician not found." },
        { status: 404 }
      );
    }

    const scheduledAt = scheduledAtIso
      ? new Date(scheduledAtIso)
      : new Date(Date.now() + 7 * 60 * 1000);
    const snapshot = attachSnapshot
      ? await buildMedicationSnapshot(session.userId)
      : null;

    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    const sessionCode = `CON-${randomDigits}`;
    const jitsiRoom = `tabura-consult-${sessionCode.toLowerCase()}-${Date.now().toString(36)}`;

    const created = await prisma.consultation.create({
      data: {
        sessionCode,
        patientId: session.userId,
        doctorId: doctor.id,
        slotLabel,
        scheduledAt,
        durationMin,
        status: "UPCOMING",
        reason:
          reason ||
          snapshot?.warnings[0]?.detail ||
          "Express medication & timing review",
        attachSnapshot,
        snapshotJson: snapshot ? JSON.stringify(snapshot) : null,
        jitsiRoom,
      },
      include: {
        doctor: { include: { user: { select: { name: true } } } },
      },
    });

    return NextResponse.json(
      {
        consultation: {
          id: created.id,
          sessionCode: created.sessionCode,
          doctorId: created.doctorId,
          doctorName: created.doctor.user.name,
          doctorSpecialty: created.doctor.specialty,
          slotLabel: created.slotLabel,
          scheduledAt: created.scheduledAt.toISOString(),
          durationMin: created.durationMin,
          status: created.status,
          reason: created.reason,
          attachSnapshot: created.attachSnapshot,
          jitsiRoom: created.jitsiRoom,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/consultations]", error);
    return NextResponse.json(
      { error: "Failed to book express slot." },
      { status: 500 }
    );
  }
}
