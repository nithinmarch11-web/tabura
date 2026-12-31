import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const VALID_STATUSES = new Set(["ONLINE", "BUSY", "OFFLINE"]);

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId || session.role !== "DOCTOR") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const status = String(body?.status ?? "").toUpperCase();
    if (!VALID_STATUSES.has(status)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }

    const updated = await prisma.doctor.update({
      where: { userId: session.userId },
      data: { status },
      select: { id: true, status: true },
    });

    return NextResponse.json({ status: updated.status });
  } catch (error) {
    console.error("[PATCH /api/doctor/status]", error);
    return NextResponse.json(
      { error: "Failed to update availability." },
      { status: 500 }
    );
  }
}
