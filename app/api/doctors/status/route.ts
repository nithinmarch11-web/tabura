import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  ensureDoctorProfileForUser,
  ensureDoctorsSeeded,
} from "@/lib/teleconsult";

const VALID_STATUSES = new Set(["ONLINE", "BUSY", "OFFLINE"]);

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId || session.role !== "DOCTOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureDoctorsSeeded();
    const doctorProfile = await ensureDoctorProfileForUser(session.userId);
    if (!doctorProfile) {
      return NextResponse.json(
        { error: "Doctor profile not found." },
        { status: 404 }
      );
    }

    const body = await req.json();
    const status = String(body?.status ?? "").toUpperCase();
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }

    const nextAvailableMinRaw = body?.nextAvailableMin;
    const nextAvailableMin =
      typeof nextAvailableMinRaw === "number" &&
      Number.isFinite(nextAvailableMinRaw) &&
      nextAvailableMinRaw >= 1
        ? Math.round(nextAvailableMinRaw)
        : status === "ONLINE"
        ? 7
        : status === "BUSY"
        ? 15
        : doctorProfile.nextAvailableMin;

    const updated = await prisma.doctor.update({
      where: { id: doctorProfile.id },
      data: { status, nextAvailableMin },
      select: { id: true, status: true, nextAvailableMin: true },
    });

    return NextResponse.json({
      status: updated.status,
      nextAvailableMin: updated.nextAvailableMin,
      doctor: updated,
    });
  } catch (error) {
    console.error("[PATCH /api/doctors/status]", error);
    return NextResponse.json(
      { error: "Failed to update availability." },
      { status: 500 }
    );
  }
}
