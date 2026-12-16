import type { DoseStatus, getMedications } from "@/app/actions/medications";

export type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];

export type UiDoseStatus = DoseStatus | "SNOOZED";

export interface DailyDoseSlot {
  slotKey: string;
  medicationId: string;
  doseLogId?: string;
  name: string;
  dosage: string;
  frequency: string;
  instructions: string;
  stockCount: number;
  lowStockAlert: number;
  isCritical: boolean;
  durationDays?: number | null;
  courseDayLabel?: string | null;
  scheduledAt: Date;
  baseScheduledAt: Date;
  takenAt: Date | null;
  status: UiDoseStatus;
  timeLabel: string;
  period: "Morning" | "Midday" | "Afternoon" | "Evening" | "Bedtime";
}

export function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function getCourseProgress(
  med: Pick<DbMedication, "createdAt" | "durationDays" | "status" | "endedAt">,
  targetDate: Date
) {
  if (!med.durationDays || med.durationDays <= 0) {
    return {
      isShortCourse: false,
      dayNumber: null,
      totalDays: null,
      isWithinCourse: med.status !== "COMPLETED",
      label: null,
    };
  }

  const start = new Date(med.createdAt);
  const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const targetDay = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  );

  const diffDays = Math.floor(
    (targetDay.getTime() - startDay.getTime()) / (24 * 60 * 60 * 1000)
  );
  const dayNumber = diffDays + 1;
  const isWithinCourse =
    med.status !== "COMPLETED" && dayNumber >= 1 && dayNumber <= med.durationDays;

  return {
    isShortCourse: true,
    dayNumber,
    totalDays: med.durationDays,
    isWithinCourse,
    label:
      dayNumber > med.durationDays
        ? `${med.durationDays}-day course ended`
        : dayNumber >= 1
          ? `Day ${dayNumber} of ${med.durationDays}`
          : `${med.durationDays}-day course`,
  };
}

export function parseScheduleTimes(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const cleaned = parsed.map((item) => String(item).trim()).filter(Boolean);
      if (cleaned.length > 0) return cleaned;
    }
  } catch {
    // Fallback below
  }
  const trimmed = raw.trim();
  if (trimmed) return [trimmed];
  return ["08:00"];
}

export function parseTimeOfDay(timeStr: string): { hours: number; minutes: number } {
  const amPmMatch = timeStr.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (amPmMatch) {
    let hours = Number(amPmMatch[1]);
    const minutes = Number(amPmMatch[2]);
    const meridiem = amPmMatch[3].toUpperCase();
    if (meridiem === "PM" && hours < 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return { hours, minutes };
    }
  }

  const twentyFourMatch = timeStr.match(/(\d{1,2}):(\d{2})/);
  if (twentyFourMatch) {
    const hours = Number(twentyFourMatch[1]);
    const minutes = Number(twentyFourMatch[2]);
    if (hours >= 0 && hours <= 23 && minutes >= 0 && minutes <= 59) {
      return { hours, minutes };
    }
  }

  return { hours: 8, minutes: 0 };
}

export function formatTimeLabel(date: Date): string {
  return date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function getTimePeriod(hours: number): DailyDoseSlot["period"] {
  if (hours < 11) return "Morning";
  if (hours < 14) return "Midday";
  if (hours < 17) return "Afternoon";
  if (hours < 21) return "Evening";
  return "Bedtime";
}

export function buildDailyDoseSlots(
  medications: DbMedication[],
  targetDate: Date
): DailyDoseSlot[] {
  const slots: DailyDoseSlot[] = [];

  for (const med of medications) {
    const sameDayLogs = med.doseLogs
      .filter((log) => isSameLocalDay(new Date(log.scheduledAt), targetDate))
      .sort(
        (a, b) =>
          new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      );

    const course = getCourseProgress(med, targetDate);

    // If a short course has ended or was archived, only keep days with existing logs
    if (!course.isWithinCourse && sameDayLogs.length === 0) {
      continue;
    }

    const times = parseScheduleTimes(med.scheduleTimes);
    const usedLogIds = new Set<string>();

    const baseSlots = times.map((timeStr, idx) => {
      const { hours, minutes } = parseTimeOfDay(timeStr);
      const baseDate = new Date(
        targetDate.getFullYear(),
        targetDate.getMonth(),
        targetDate.getDate(),
        hours,
        minutes,
        0,
        0
      );
      return { idx, baseDate };
    });

    const matchedLogs = baseSlots.map(({ baseDate }) => {
      const exactMatch = sameDayLogs.find(
        (log) =>
          !usedLogIds.has(log.id) &&
          Math.abs(new Date(log.scheduledAt).getTime() - baseDate.getTime()) < 60_000
      );
      if (exactMatch) {
        usedLogIds.add(exactMatch.id);
        return exactMatch;
      }
      return undefined;
    });

    baseSlots.forEach(({ idx, baseDate }, i) => {
      let log = matchedLogs[i];
      if (!log) {
        const fallback = sameDayLogs.find((candidate) => !usedLogIds.has(candidate.id));
        if (fallback) {
          usedLogIds.add(fallback.id);
          log = fallback;
        }
      }

      const effectiveScheduledAt = log ? new Date(log.scheduledAt) : baseDate;
      const isSnoozed =
        log?.status === "PENDING" &&
        effectiveScheduledAt.getTime() > baseDate.getTime() + 60_000;

      const status: UiDoseStatus = log
        ? isSnoozed
          ? "SNOOZED"
          : (log.status as DoseStatus)
        : "PENDING";

      slots.push({
        slotKey: `${med.id}-${idx}-${baseDate.toISOString()}`,
        medicationId: med.id,
        doseLogId: log?.id,
        name: med.name,
        dosage: med.dosage,
        frequency: med.frequency,
        instructions: med.instructions || "Take as prescribed",
        stockCount: med.stockCount,
        lowStockAlert: med.lowStockAlert,
        isCritical: med.isCritical,
        durationDays: med.durationDays,
        courseDayLabel: course.label,
        scheduledAt: effectiveScheduledAt,
        baseScheduledAt: baseDate,
        takenAt: log?.takenAt ? new Date(log.takenAt) : null,
        status,
        timeLabel: formatTimeLabel(effectiveScheduledAt),
        period: getTimePeriod(effectiveScheduledAt.getHours()),
      });
    });
  }

  return slots.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}

export function getSnoozedDate(slot: DailyDoseSlot, minutes = 15): Date {
  const anchor = Math.max(Date.now(), slot.scheduledAt.getTime());
  return new Date(anchor + minutes * 60 * 1000);
}

export function getWeekDays(referenceDate: Date) {
  const dayOfWeek = referenceDate.getDay();
  const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() + mondayOffset
  );

  const dayLetters = ["M", "T", "W", "T", "F", "S", "S"];
  const today = new Date();

  return dayLetters.map((letter, idx) => {
    const date = new Date(
      monday.getFullYear(),
      monday.getMonth(),
      monday.getDate() + idx
    );
    return {
      day: letter,
      dateNum: date.getDate(),
      date,
      isToday: isSameLocalDay(date, today),
    };
  });
}

export function computeWeeklyAdherence(medications: DbMedication[], referenceDate: Date) {
  const weekDays = getWeekDays(referenceDate);
  let totalScheduled = 0;
  let totalTaken = 0;
  let perfectDays = 0;

  for (const wd of weekDays) {
    if (wd.date.getTime() > referenceDate.getTime() && !wd.isToday) {
      continue;
    }
    const daySlots = buildDailyDoseSlots(medications, wd.date);
    totalScheduled += daySlots.length;
    const takenOnDay = daySlots.filter((s) => s.status === "TAKEN").length;
    totalTaken += takenOnDay;
    if (daySlots.length > 0 && takenOnDay === daySlots.length) {
      perfectDays += 1;
    }
  }

  const percent =
    totalScheduled > 0 ? Math.round((totalTaken / totalScheduled) * 100) : 0;

  return {
    totalScheduled,
    totalTaken,
    percent,
    perfectDays,
  };
}