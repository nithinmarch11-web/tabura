import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildMedicationSnapshot, type MedicationSnapshot } from "@/lib/teleconsult";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const consultation = await prisma.consultation.findUnique({
      where: { id },
      include: {
        patient: {
          select: { id: true, name: true, email: true, dob: true, bloodType: true },
        },
        doctor: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
    });

    if (!consultation) {
      return NextResponse.json(
        { error: "Consultation not found." },
        { status: 404 }
      );
    }

    const isPatient = consultation.patientId === session.userId;
    const isDoctor =
      session.role === "DOCTOR" && consultation.doctor.userId === session.userId;

    if (!isPatient && !isDoctor) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let snapshot: MedicationSnapshot | null = null;
    if (consultation.attachSnapshot) {
      if (consultation.snapshotJson) {
        try {
          snapshot = JSON.parse(consultation.snapshotJson) as MedicationSnapshot;
        } catch {
          snapshot = await buildMedicationSnapshot(consultation.patientId);
        }
      } else {
        snapshot = await buildMedicationSnapshot(consultation.patientId);
      }
    }

    return NextResponse.json({
      consultation: {
        id: consultation.id,
        sessionCode: consultation.sessionCode,
        status: consultation.status,
        slotLabel: consultation.slotLabel,
        scheduledAt: consultation.scheduledAt.toISOString(),
        durationMin: consultation.durationMin,
        reason: consultation.reason,
        attachSnapshot: consultation.attachSnapshot,
        jitsiRoom: consultation.jitsiRoom,
        assessmentNotes: consultation.assessmentNotes ?? "",
        followUpNotes: consultation.followUpNotes ?? "",
        startedAt: consultation.startedAt?.toISOString() ?? null,
        endedAt: consultation.endedAt?.toISOString() ?? null,
        patient: {
          id: consultation.patient.id,
          name: consultation.patient.name,
          code: consultation.patient.id.slice(-4).toUpperCase(),
          bloodType: consultation.patient.bloodType,
        },
        doctor: {
          id: consultation.doctor.id,
          name: consultation.doctor.user.name,
          specialty: consultation.doctor.specialty,
          clinicianCode: consultation.doctor.clinicianCode,
        },
      },
      snapshot,
      viewerRole: isDoctor ? "DOCTOR" : "PATIENT",
    });
  } catch (error) {
    console.error("[GET /api/consultations/[id]]", error);
    return NextResponse.json(
      { error: "Failed to load consultation." },
      { status: 500 }
    );
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const consultation = await prisma.consultation.findUnique({
      where: { id },
      include: { doctor: true },
    });

    if (!consultation) {
      return NextResponse.json(
        { error: "Consultation not found." },
        { status: 404 }
      );
    }

    const isPatient = consultation.patientId === session.userId;
    const isDoctor =
      session.role === "DOCTOR" && consultation.doctor.userId === session.userId;
    if (!isDoctor && !isPatient) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const action = String(body?.action ?? body?.status ?? "").toUpperCase();

    if (isPatient && !isDoctor) {
      if (action === "CANCEL" || action === "CANCELLED") {
        const updated = await prisma.consultation.update({
          where: { id },
          data: { status: "CANCELLED" },
        });
        return NextResponse.json({
          consultation: { id: updated.id, status: updated.status },
        });
      }
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data: {
      status?: string;
      startedAt?: Date;
      endedAt?: Date;
      assessmentNotes?: string;
      followUpNotes?: string;
    } = {};

    if (typeof body?.assessmentNotes === "string") {
      data.assessmentNotes = body.assessmentNotes;
    }
    if (typeof body?.followUpNotes === "string") {
      data.followUpNotes = body.followUpNotes;
    }

    if (action === "START" || action === "IN_PROGRESS") {
      data.status = "IN_PROGRESS";
      if (!consultation.startedAt) data.startedAt = new Date();
    } else if (action === "SKIP" || action === "SKIPPED") {
      data.status = "SKIPPED";
    } else if (action === "CANCEL" || action === "CANCELLED") {
      data.status = "CANCELLED";
    } else if (action === "COMPLETE" || action === "COMPLETED") {
      data.status = "COMPLETED";
      data.endedAt = new Date();
      if (!consultation.startedAt) data.startedAt = new Date();
    }

    const updated = await prisma.consultation.update({
      where: { id },
      data,
    });

    return NextResponse.json({
      consultation: {
        id: updated.id,
        status: updated.status,
        assessmentNotes: updated.assessmentNotes,
        followUpNotes: updated.followUpNotes,
        startedAt: updated.startedAt?.toISOString() ?? null,
        endedAt: updated.endedAt?.toISOString() ?? null,
      },
    });
  } catch (error) {
    console.error("[PATCH /api/consultations/[id]]", error);
    return NextResponse.json(
      { error: "Failed to update consultation." },
      { status: 500 }
    );
  }
}
