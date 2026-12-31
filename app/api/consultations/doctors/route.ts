import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { buildExpressSlots, ensureDoctorsSeeded } from "@/lib/teleconsult";

export async function GET() {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureDoctorsSeeded();

    const doctorsRaw = await prisma.doctor.findMany({
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
      orderBy: { nextAvailableMin: "asc" },
    });

    const doctors = doctorsRaw.map((doc) => ({
      id: doc.id,
      name: doc.user.name,
      specialty: doc.specialty,
      clinicianCode: doc.clinicianCode,
      status: doc.status,
      nextAvailableMin: doc.nextAvailableMin,
      slots: buildExpressSlots(doc.nextAvailableMin),
    }));

    return NextResponse.json({ doctors });
  } catch (error) {
    console.error("[GET /api/consultations/doctors]", error);
    return NextResponse.json(
      { error: "Failed to load clinicians." },
      { status: 500 }
    );
  }
}
