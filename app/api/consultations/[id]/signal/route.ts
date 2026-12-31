import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type SignalRole = "DOCTOR" | "PATIENT";
export type SignalType = "hello" | "offer" | "answer" | "ice-candidate" | "leave";

export interface SignalMessage {
  seq: number;
  senderRole: SignalRole;
  type: SignalType;
  payload: unknown;
  timestamp: number;
}

interface RoomSignalState {
  messages: SignalMessage[];
  peerLastSeen: Record<SignalRole, number>;
  updatedAt: number;
}

const ROOM_TTL_MS = 2 * 60 * 60 * 1000;
const PEER_ONLINE_WINDOW_MS = 6000;
const VALID_TYPES = new Set<SignalType>([
  "hello",
  "offer",
  "answer",
  "ice-candidate",
  "leave",
]);

const globalForSignals = globalThis as unknown as {
  __taburaSignalRooms?: Map<string, RoomSignalState>;
};

const signalRooms =
  globalForSignals.__taburaSignalRooms ?? new Map<string, RoomSignalState>();
globalForSignals.__taburaSignalRooms = signalRooms;

function cleanupExpiredMemoryRooms(now: number) {
  for (const [key, room] of signalRooms.entries()) {
    if (now - room.updatedAt > ROOM_TTL_MS) {
      signalRooms.delete(key);
    }
  }
}

function getOrCreateMemoryRoom(
  consultationId: string,
  now: number
): RoomSignalState {
  cleanupExpiredMemoryRooms(now);
  let room = signalRooms.get(consultationId);
  if (!room) {
    room = {
      messages: [],
      peerLastSeen: { DOCTOR: 0, PATIENT: 0 },
      updatedAt: now,
    };
    signalRooms.set(consultationId, room);
  }
  room.updatedAt = now;
  return room;
}

async function authorizeParticipant(
  consultationId: string
): Promise<{ role: SignalRole } | { error: NextResponse }> {
  const session = await getSession();
  if (!session?.userId) {
    console.warn(`[signal] Unauthorized request for consultation ${consultationId}`);
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const consultation = await prisma.consultation.findUnique({
    where: { id: consultationId },
    select: {
      id: true,
      patientId: true,
      doctor: { select: { userId: true } },
    },
  });

  if (!consultation) {
    console.warn(`[signal] Consultation not found: ${consultationId}`);
    return {
      error: NextResponse.json(
        { error: "Consultation not found." },
        { status: 404 }
      ),
    };
  }

  const isDoctor =
    session.role === "DOCTOR" && consultation.doctor.userId === session.userId;
  const isPatient = consultation.patientId === session.userId;

  if (!isDoctor && !isPatient) {
    console.warn(
      `[signal] Forbidden access by user ${session.userId} (role=${session.role}) for consultation ${consultationId}`
    );
    return {
      error: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { role: isDoctor ? "DOCTOR" : "PATIENT" };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const auth = await authorizeParticipant(id);
    if ("error" in auth) return auth.error;

    const now = Date.now();
    const otherRole: SignalRole = auth.role === "DOCTOR" ? "PATIENT" : "DOCTOR";
    const sinceParam = Number(req.nextUrl.searchParams.get("since") ?? "0");
    const since = Number.isFinite(sinceParam) && sinceParam >= 0 ? sinceParam : 0;

    // Update presence in memory + Postgres so serverless invocations share state
    const memRoom = getOrCreateMemoryRoom(id, now);
    memRoom.peerLastSeen[auth.role] = now;

    await prisma.consultPresence.upsert({
      where: {
        consultationId_role: { consultationId: id, role: auth.role },
      },
      update: { lastSeenAt: new Date(now) },
      create: {
        consultationId: id,
        role: auth.role,
        lastSeenAt: new Date(now),
      },
    });

    const [rows, otherPresence] = await Promise.all([
      prisma.consultSignal.findMany({
        where: {
          consultationId: id,
          senderRole: otherRole,
          seq: { gt: since },
        },
        orderBy: { seq: "asc" },
        take: 100,
      }),
      prisma.consultPresence.findUnique({
        where: {
          consultationId_role: { consultationId: id, role: otherRole },
        },
        select: { lastSeenAt: true },
      }),
    ]);

    const messages: SignalMessage[] = rows.map((row) => {
      let parsedPayload: unknown = null;
      if (row.payloadJson) {
        try {
          parsedPayload = JSON.parse(row.payloadJson);
        } catch {
          parsedPayload = null;
        }
      }
      return {
        seq: row.seq,
        senderRole: row.senderRole as SignalRole,
        type: row.type as SignalType,
        payload: parsedPayload,
        timestamp: row.createdAt.getTime(),
      };
    });

    const latestSeq =
      messages.length > 0 ? messages[messages.length - 1].seq : since;
    const dbPeerLastSeen = otherPresence?.lastSeenAt.getTime() ?? 0;
    const peerLastSeenMs = Math.max(
      memRoom.peerLastSeen[otherRole],
      dbPeerLastSeen
    );
    const peerOnline = now - peerLastSeenMs < PEER_ONLINE_WINDOW_MS;

    return NextResponse.json({
      messages,
      latestSeq,
      peerOnline,
      peerLastSeen: {
        DOCTOR: Math.max(
          memRoom.peerLastSeen.DOCTOR,
          auth.role === "DOCTOR" ? now : dbPeerLastSeen
        ),
        PATIENT: Math.max(
          memRoom.peerLastSeen.PATIENT,
          auth.role === "PATIENT" ? now : dbPeerLastSeen
        ),
      },
    });
  } catch (error) {
    console.error("[GET /api/consultations/[id]/signal]", error);
    return NextResponse.json(
      { error: "Failed to poll signaling messages." },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const auth = await authorizeParticipant(id);
    if ("error" in auth) return auth.error;

    const body = await req.json();
    const type = String(body?.type ?? "") as SignalType;
    if (!VALID_TYPES.has(type)) {
      return NextResponse.json(
        { error: "Invalid signaling message type." },
        { status: 400 }
      );
    }

    const now = Date.now();
    const memRoom = getOrCreateMemoryRoom(id, now);
    memRoom.peerLastSeen[auth.role] = now;

    const payloadJson =
      body?.payload !== undefined && body?.payload !== null
        ? JSON.stringify(body.payload)
        : null;

    // Opportunistically prune expired signals (> 2h old) + persist new signal
    const cutoff = new Date(now - ROOM_TTL_MS);
    const [, created] = await prisma.$transaction([
      prisma.consultSignal.deleteMany({
        where: { createdAt: { lt: cutoff } },
      }),
      prisma.consultSignal.create({
        data: {
          consultationId: id,
          senderRole: auth.role,
          type,
          payloadJson,
        },
        select: { seq: true },
      }),
    ]);

    await prisma.consultPresence.upsert({
      where: {
        consultationId_role: { consultationId: id, role: auth.role },
      },
      update: { lastSeenAt: new Date(now) },
      create: {
        consultationId: id,
        role: auth.role,
        lastSeenAt: new Date(now),
      },
    });

    const msg: SignalMessage = {
      seq: created.seq,
      senderRole: auth.role,
      type,
      payload: body?.payload ?? null,
      timestamp: now,
    };
    memRoom.messages.push(msg);
    if (memRoom.messages.length > 250) {
      memRoom.messages = memRoom.messages.slice(-250);
    }

    return NextResponse.json({ ok: true, seq: created.seq });
  } catch (error) {
    console.error("[POST /api/consultations/[id]/signal]", error);
    return NextResponse.json(
      { error: "Failed to enqueue signaling message." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const auth = await authorizeParticipant(id);
    if ("error" in auth) return auth.error;

    signalRooms.delete(id);
    await prisma.$transaction([
      prisma.consultSignal.deleteMany({ where: { consultationId: id } }),
      prisma.consultPresence.deleteMany({ where: { consultationId: id } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[DELETE /api/consultations/[id]/signal]", error);
    return NextResponse.json(
      { error: "Failed to clear signaling room." },
      { status: 500 }
    );
  }
}
