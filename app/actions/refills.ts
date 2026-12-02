"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";

export type RefillStatus =
  | "PENDING"
  | "APPROVED"
  | "DISPENSED"
  | "FULFILLED"
  | "CANCELLED";

export interface RequestRefillInput {
  medicationId: string;
  quantity?: number;
  pharmacy?: string | null;
}

export interface UpdateRefillStatusInput {
  refillId: string;
  status: RefillStatus;
}

const VALID_REFILL_STATUSES: ReadonlySet<RefillStatus> = new Set([
  "PENDING",
  "APPROVED",
  "DISPENSED",
  "FULFILLED",
  "CANCELLED",
]);

async function requireUserId(): Promise<string> {
  const session = await getSession();
  if (!session?.userId) {
    throw new Error("Unauthorized");
  }
  return session.userId;
}

function revalidateRefillPaths() {
  revalidatePath("/refills");
  revalidatePath("/medications");
  revalidatePath("/");
}

/**
 * Returns the authenticated user's medications (ordered by lowest stock) and refill requests.
 */
export async function getRefillsData() {
  const userId = await requireUserId();

  const [medications, refillRequests] = await Promise.all([
    prisma.medication.findMany({
      where: { userId },
      include: {
        refills: {
          orderBy: { requestedAt: "desc" },
        },
      },
      orderBy: [{ stockCount: "asc" }, { createdAt: "desc" }],
    }),
    prisma.refillRequest.findMany({
      where: { userId },
      include: {
        medication: {
          select: {
            id: true,
            name: true,
            dosage: true,
            frequency: true,
            stockCount: true,
            lowStockAlert: true,
          },
        },
      },
      orderBy: { requestedAt: "desc" },
    }),
  ]);

  return { medications, refillRequests };
}

/**
 * Creates a RefillRequest record for a medication owned by the authenticated user.
 */
export async function requestRefill(input: RequestRefillInput) {
  const userId = await requireUserId();
  const medicationId = input.medicationId.trim();

  if (!medicationId) {
    throw new Error("Medication ID is required.");
  }

  const medication = await prisma.medication.findFirst({
    where: { id: medicationId, userId },
    select: { id: true },
  });

  if (!medication) {
    throw new Error("Medication not found.");
  }

  const quantity =
    input.quantity !== undefined && Number.isFinite(input.quantity)
      ? Math.max(1, Math.floor(input.quantity))
      : 30;

  const existingPending = await prisma.refillRequest.findFirst({
    where: {
      userId,
      medicationId: medication.id,
      status: { in: ["PENDING", "APPROVED", "DISPENSED"] },
    },
  });

  if (existingPending) {
    return existingPending;
  }

  const refill = await prisma.refillRequest.create({
    data: {
      userId,
      medicationId: medication.id,
      quantity,
      pharmacy: input.pharmacy?.trim() || "Walgreens #4912",
      status: "PENDING",
    },
  });

  revalidateRefillPaths();
  return refill;
}

/**
 * Updates a RefillRequest status and adds its quantity to Medication.stockCount when fulfilled.
 */
export async function updateRefillStatus(input: UpdateRefillStatusInput) {
  const userId = await requireUserId();
  const refillId = input.refillId.trim();

  if (!refillId) {
    throw new Error("Refill ID is required.");
  }

  if (!VALID_REFILL_STATUSES.has(input.status)) {
    throw new Error(`Invalid refill status: ${input.status}`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.refillRequest.findFirst({
      where: { id: refillId, userId },
    });

    if (!existing) {
      throw new Error("Refill request not found.");
    }

    const refill = await tx.refillRequest.update({
      where: { id: existing.id },
      data: { status: input.status },
    });

    if (input.status === "FULFILLED" && existing.status !== "FULFILLED") {
      await tx.medication.update({
        where: { id: existing.medicationId },
        data: { stockCount: { increment: existing.quantity } },
      });
    }

    return refill;
  });

  revalidateRefillPaths();
  return updated;
}
