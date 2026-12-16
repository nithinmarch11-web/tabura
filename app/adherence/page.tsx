"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import DoctorSummaryModal from "@/components/DoctorSummaryModal";
import { ActionButton, SegmentedTabs, ToastBanner } from "@/components/MotionUI";
import { SkeletonBlock } from "@/components/Skeletons";
import { getMedications } from "@/app/actions/medications";

type TimeRange = "7d" | "30d" | "90d" | "ytd";
type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];
type DbDoseLog = DbMedication["doseLogs"][number];

interface DayAdherence {
  key: string;
  day: number;
  date: string;
  rate: number;
  status: "complete" | "partial" | "missed" | "none";
  dosesTaken: number;
  dosesTotal: number;
}

function startOfLocalDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    0,
    0,
    0,
    0
  );
}

function endOfLocalDay(date: Date): Date {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    23,
    59,
    59,
    999
  );
}

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getRangeBounds(
  range: TimeRange,
  today: Date
): { start: Date; end: Date } {
  const end = endOfLocalDay(today);
  if (range === "ytd") {
    return {
      start: new Date(today.getFullYear(), 0, 1, 0, 0, 0, 0),
      end,
    };
  }
  const daysBack = range === "7d" ? 6 : range === "30d" ? 29 : 89;
  return {
    start: new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - daysBack,
      0,
      0,
      0,
      0
    ),
    end,
  };
}

function computeRangeStats(
  allLogs: DbDoseLog[],
  range: TimeRange,
  today: Date
) {
  const { start, end } = getRangeBounds(range, today);
  const spanMs = end.getTime() - start.getTime() + 1;
  const prevStart = new Date(start.getTime() - spanMs);
  const prevEnd = new Date(start.getTime() - 1);

  const inRange = allLogs.filter((l) => {
    const ts = new Date(l.scheduledAt).getTime();
    return ts >= start.getTime() && ts <= end.getTime();
  });

  const inPrevRange = allLogs.filter((l) => {
    const ts = new Date(l.scheduledAt).getTime();
    return ts >= prevStart.getTime() && ts <= prevEnd.getTime();
  });

  const total = inRange.length;
  const taken = inRange.filter((l) => l.status === "TAKEN");
  const missed = inRange.filter((l) => l.status === "MISSED").length;
  const skipped = inRange.filter((l) => l.status === "SKIPPED").length;
  const unfulfilled = missed + skipped;

  const rateNum = total > 0 ? (taken.length / total) * 100 : 0;
  const prevRateNum =
    inPrevRange.length > 0
      ? (inPrevRange.filter((l) => l.status === "TAKEN").length /
        inPrevRange.length) *
      100
      : null;

  const delta =
    total === 0
      ? "No logs in range"
      : prevRateNum === null
        ? "First tracked period"
        : `${rateNum - prevRateNum >= 0 ? "+" : ""}${(
          rateNum - prevRateNum
        ).toFixed(1)}% vs prev`;

  const onTimeCount = taken.filter((l) => {
    if (!l.takenAt) return true;
    const diffMs = Math.abs(
      new Date(l.takenAt).getTime() - new Date(l.scheduledAt).getTime()
    );
    return diffMs <= 60 * 60 * 1000;
  }).length;

  const onTimeNum = total > 0 ? (onTimeCount / total) * 100 : 0;

  return {
    rate: `${rateNum.toFixed(1)}%`,
    rateNum,
    delta,
    onTime: `${onTimeNum.toFixed(1)}%`,
    onTimeSub: `${onTimeCount} of ${total} doses`,
    missed: `${unfulfilled} Dose${unfulfilled === 1 ? "" : "s"}`,
    missedSub: `${missed} missed • ${skipped} skipped`,
    total,
  };
}

function computeStreaks(allLogs: DbDoseLog[], today: Date) {
  const byDay = new Map<string, DbDoseLog[]>();
  for (const log of allLogs) {
    const key = toDayKey(new Date(log.scheduledAt));
    const list = byDay.get(key) ?? [];
    list.push(log);
    byDay.set(key, list);
  }

  const perfectDayKeys = new Set<string>();
  for (const [key, logs] of byDay.entries()) {
    if (logs.length > 0 && logs.every((l) => l.status === "TAKEN")) {
      perfectDayKeys.add(key);
    }
  }

  if (perfectDayKeys.size === 0) {
    return { activeStreak: 0, recordStreak: 0 };
  }

  let activeStreak = 0;
  const todayStart = startOfLocalDay(today);
  const todayKey = toDayKey(todayStart);
  const startOffset = byDay.has(todayKey) ? 0 : 1;

  for (let offset = startOffset; offset < 365; offset++) {
    const d = new Date(
      todayStart.getFullYear(),
      todayStart.getMonth(),
      todayStart.getDate() - offset
    );
    if (perfectDayKeys.has(toDayKey(d))) {
      activeStreak += 1;
    } else {
      break;
    }
  }

  const sortedDates = Array.from(perfectDayKeys)
    .sort()
    .map((key) => {
      const [y, m, d] = key.split("-").map(Number);
      return new Date(y, m - 1, d).getTime();
    });

  let recordStreak = 0;
  let currentRun = 0;
  for (let i = 0; i < sortedDates.length; i++) {
    if (i === 0 || sortedDates[i] - sortedDates[i - 1] === 86_400_000) {
      currentRun += 1;
    } else {
      currentRun = 1;
    }
    if (currentRun > recordStreak) recordStreak = currentRun;
  }

  return { activeStreak, recordStreak };
}

function buildHeatmapData(allLogs: DbDoseLog[], today: Date) {
  const byDay = new Map<string, DbDoseLog[]>();
  for (const log of allLogs) {
    const key = toDayKey(new Date(log.scheduledAt));
    const list = byDay.get(key) ?? [];
    list.push(log);
    byDay.set(key, list);
  }

  const firstDay = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - 29
  );
  const leadingSpacers = (firstDay.getDay() + 6) % 7;

  const days: DayAdherence[] = [];
  for (let offset = 29; offset >= 0; offset--) {
    const d = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() - offset
    );
    const key = toDayKey(d);
    const logs = byDay.get(key) ?? [];
    const dosesTotal = logs.length;
    const dosesTaken = logs.filter((l) => l.status === "TAKEN").length;
    const rate = dosesTotal > 0 ? Math.round((dosesTaken / dosesTotal) * 100) : 0;

    let status: DayAdherence["status"] = "none";
    if (dosesTotal > 0) {
      if (dosesTaken === dosesTotal) status = "complete";
      else if (dosesTaken > 0) status = "partial";
      else status = "missed";
    }

    days.push({
      key,
      day: d.getDate(),
      date: d.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
      }),
      rate,
      status,
      dosesTaken,
      dosesTotal,
    });
  }

  return { leadingSpacers, days };
}

function buildWeeklyTrend(allLogs: DbDoseLog[], today: Date) {
  const todayEnd = endOfLocalDay(today);
  const points: Array<{ x: number; y: number; rate: number; val: string }> = [];

  for (let w = 6; w >= 0; w--) {
    const weekEnd = new Date(
      todayEnd.getFullYear(),
      todayEnd.getMonth(),
      todayEnd.getDate() - w * 7,
      23,
      59,
      59,
      999
    );
    const weekStart = new Date(
      weekEnd.getFullYear(),
      weekEnd.getMonth(),
      weekEnd.getDate() - 6,
      0,
      0,
      0,
      0
    );

    const logs = allLogs.filter((l) => {
      const ts = new Date(l.scheduledAt).getTime();
      return ts >= weekStart.getTime() && ts <= weekEnd.getTime();
    });

    const rate =
      logs.length > 0
        ? Math.round(
          (logs.filter((l) => l.status === "TAKEN").length / logs.length) *
          100
        )
        : 0;

    const index = 6 - w;
    const x = 20 + Math.round((index * 460) / 6);
    const y = Math.round(130 - rate * 1.0);

    points.push({
      x,
      y,
      rate,
      val: `${rate}%`,
    });
  }

  if (points.length === 0) {
    return { points: [], linePath: "", areaPath: "", trendDiff: 0 };
  }

  const linePath = points
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${pt.x} ${pt.y}`)
    .join(" ");
  const areaPath = `${linePath} L ${points[points.length - 1].x} 150 L ${points[0].x} 150 Z`;
  const trendDiff = points[points.length - 1].rate - points[0].rate;

  return { points, linePath, areaPath, trendDiff };
}

export default function AdherencePage() {
  const [medications, setMedications] = useState<DbMedication[]>([]);
  const [today, setToday] = useState<Date | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [timeRange, setTimeRange] = useState<TimeRange>("30d");
  const [selectedDayInfo, setSelectedDayInfo] = useState<DayAdherence | null>(
    null
  );
  const [isSummaryOpen, setIsSummaryOpen] = useState(false);
  const [toastInfo, setToastInfo] = useState<{
    title: string;
    subtitle: string;
    icon?: string;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const triggerToast = useCallback(
    (info: { title: string; subtitle: string; icon?: string }) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToastInfo(info);
      toastTimerRef.current = window.setTimeout(() => {
        setToastInfo(null);
        toastTimerRef.current = null;
      }, 3500);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    getMedications()
      .then((rows) => {
        if (!active) return;
        setToday(new Date());
        setMedications(rows);
      })
      .catch(() => {
        if (!active) return;
        setToday(new Date());
        triggerToast({
          title: "Could not load adherence telemetry",
          subtitle: "Showing available local state",
          icon: "error",
        });
      })
      .finally(() => {
        if (active) setIsInitialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [triggerToast]);

  const allLogs = useMemo(
    () => medications.flatMap((m) => m.doseLogs),
    [medications]
  );

  const activeStats = useMemo(() => {
    if (!today) {
      return {
        rate: "0.0%",
        rateNum: 0,
        delta: "Loading...",
        onTime: "0.0%",
        onTimeSub: "0 of 0 doses",
        missed: "0 Doses",
        missedSub: "0 missed • 0 skipped",
        total: 0,
      };
    }
    return computeRangeStats(allLogs, timeRange, today);
  }, [allLogs, timeRange, today]);

  const streaks = useMemo(() => {
    if (!today) return { activeStreak: 0, recordStreak: 0 };
    return computeStreaks(allLogs, today);
  }, [allLogs, today]);

  const heatmap = useMemo(() => {
    if (!today) return { leadingSpacers: 0, days: [] as DayAdherence[] };
    return buildHeatmapData(allLogs, today);
  }, [allLogs, today]);

  const weeklyTrend = useMemo(() => {
    if (!today) {
      return {
        points: [],
        linePath: "",
        areaPath: "",
        trendDiff: 0,
      };
    }
    return buildWeeklyTrend(allLogs, today);
  }, [allLogs, today]);

  const drilldown = useMemo(() => {
    if (!today) return [];
    const { start, end } = getRangeBounds(timeRange, today);
    return medications.map((med) => {
      const logs = med.doseLogs.filter((l) => {
        const ts = new Date(l.scheduledAt).getTime();
        return ts >= start.getTime() && ts <= end.getTime();
      });
      const taken = logs.filter((l) => l.status === "TAKEN").length;
      const total = logs.length;
      const rate = total > 0 ? Math.round((taken / total) * 100) : 0;
      return {
        id: med.id,
        name: med.name,
        dosage: `${med.dosage} • ${med.frequency}`,
        rate,
        count: `${taken}/${total}`,
      };
    });
  }, [medications, timeRange, today]);

  const timeOfDayInsight = useMemo(() => {
    if (!today || allLogs.length === 0) {
      return {
        headline: "Start Logging Doses for Personalized Insights",
        body: "Log your scheduled morning, afternoon, and evening doses to unlock time-of-day stability telemetry.",
      };
    }
    const morningLogs = allLogs.filter(
      (l) => new Date(l.scheduledAt).getHours() < 12
    );
    const laterLogs = allLogs.filter(
      (l) => new Date(l.scheduledAt).getHours() >= 12
    );
    const morningPct =
      morningLogs.length > 0
        ? (morningLogs.filter((l) => l.status === "TAKEN").length /
          morningLogs.length) *
        100
        : null;
    const laterPct =
      laterLogs.length > 0
        ? (laterLogs.filter((l) => l.status === "TAKEN").length /
          laterLogs.length) *
        100
        : null;

    return {
      headline:
        morningPct !== null && morningPct >= 90
          ? "Morning Regimen Stability is Strong"
          : "Adherence Telemetry Summary",
      body: `Overall ${timeRange.toUpperCase()} completion is ${activeStats.rate
        } across ${activeStats.total} logged doses.${morningPct !== null
          ? ` Morning adherence: ${morningPct.toFixed(1)}%.`
          : ""
        }${laterPct !== null
          ? ` Afternoon/evening adherence: ${laterPct.toFixed(1)}%.`
          : ""
        }`,
    };
  }, [allLogs, today, timeRange, activeStats.rate, activeStats.total]);

  const handleRangeChange = (next: TimeRange) => {
    if (next === timeRange) return;
    setTimeRange(next);
    setSelectedDayInfo(null);
  };

  const handleExportPDF = () => {
    setIsSummaryOpen(true);
  };

  return (
    <AppShell
      title="Adherence Analytics"
      subtitle="Adherence & Biometric Analytics • Clinical Telemetry"
    >
      <div className="flex flex-col w-full relative">
        <div className="absolute -top-20 right-1/4 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
        <div className="absolute top-80 -left-20 w-80 h-80 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none -z-10" />

        <ToastBanner
          message={toastInfo?.title ?? null}
          subtitle={toastInfo?.subtitle}
          icon={toastInfo?.icon}
          onDismiss={() => setToastInfo(null)}
        />

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold tracking-wider uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                Clinical Telemetry
              </span>
              <span className="text-on-surface-variant text-xs">•</span>
              <span className="text-on-surface-variant text-xs font-medium">
                Standard of Care Metric
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
              Adherence Report
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Therapeutic compliance analysis and multi-week consistency
              tracking.
            </p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <SegmentedTabs
              value={timeRange}
              onChange={handleRangeChange}
              items={[
                { id: "7d", label: "7 Days" },
                { id: "30d", label: "30 Days" },
                { id: "90d", label: "90 Days" },
                { id: "ytd", label: "YTD" },
              ]}
            />

            <ActionButton
              type="button"
              onClick={handleExportPDF}
              className="px-4 py-2.5 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <span className="material-symbols-outlined text-base">
                download
              </span>
              <span className="hidden sm:inline">Export Clinical PDF</span>
            </ActionButton>
          </div>
        </div>

        {isInitialLoading ? (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8 animate-enter"
            aria-busy="true"
          >
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40 space-y-3"
              >
                <SkeletonBlock className="h-3.5 w-24 rounded-md" />
                <SkeletonBlock className="h-8 w-28 rounded-lg" />
                <SkeletonBlock className="h-3 w-full rounded-md" />
              </div>
            ))}
          </div>
        ) : (
          <div
            key={timeRange}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-8 animate-enter"
          >
            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Overall Rate
                </span>
                <span className="material-symbols-outlined text-secondary text-xl">
                  analytics
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-primary">
                  {activeStats.rate}
                </span>
                <span className="text-xs text-secondary font-bold">
                  {activeStats.delta}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2">
                Clinical target is 90%. Computed directly from DoseLog records.
              </p>
            </div>

            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  On-Time Accuracy
                </span>
                <span className="material-symbols-outlined text-secondary text-xl">
                  schedule
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-primary">
                  {activeStats.onTime}
                </span>
                <span className="text-xs text-on-surface-variant">
                  {activeStats.onTimeSub}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-surface-container mt-2 overflow-hidden">
                <div
                  className="h-full rounded-full bg-secondary"
                  style={{ width: activeStats.onTime }}
                />
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Active Streak
                </span>
                <span className="material-symbols-outlined text-secondary-fixed text-xl">
                  local_fire_department
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-primary">
                  {streaks.activeStreak} Day
                  {streaks.activeStreak === 1 ? "" : "s"}
                </span>
                <span className="text-xs text-on-surface-variant">
                  Record: {streaks.recordStreak} Day
                  {streaks.recordStreak === 1 ? "" : "s"}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2">
                Consecutive days with 100% scheduled dose logging.
              </p>
            </div>

            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between text-on-surface-variant mb-2">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Missed &amp; Skipped
                </span>
                <span className="material-symbols-outlined text-error text-xl">
                  event_busy
                </span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black text-primary">
                  {activeStats.missed}
                </span>
                <span className="text-xs text-on-surface-variant">
                  {activeStats.missedSub}
                </span>
              </div>
              <p className="text-[11px] text-on-surface-variant mt-2">
                Tracked across your active medications in this timeframe.
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start mb-8">
          <div className="lg:col-span-7 flex flex-col gap-8">
            <div className="p-6 sm:p-8 rounded-3xl bg-surface-container-lowest shadow-sm border border-surface-variant/40">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                <div>
                  <h2 className="text-lg font-bold text-primary">
                    30-Day Adherence Matrix
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Daily dose completion status for the past 30 days
                  </p>
                </div>

                <div className="flex items-center gap-3 text-xs flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-secondary" />
                    <span className="text-on-surface-variant text-[11px]">
                      100%
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-secondary-fixed" />
                    <span className="text-on-surface-variant text-[11px]">
                      Partial
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-red-400" />
                    <span className="text-on-surface-variant text-[11px]">
                      Missed
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-full bg-surface-container-high" />
                    <span className="text-on-surface-variant text-[11px]">
                      No Logs
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-on-surface-variant uppercase mb-2">
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span>Fri</span>
                <span>Sat</span>
                <span>Sun</span>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {Array.from({ length: heatmap.leadingSpacers }).map((_, idx) => (
                  <div key={`spacer-${idx}`} className="h-11" />
                ))}
                {heatmap.days.map((d) => {
                  let bgColor =
                    "bg-surface-container text-on-surface-variant hover:bg-surface-container-high";
                  if (d.status === "complete") {
                    bgColor = "bg-secondary text-white hover:bg-secondary/90";
                  } else if (d.status === "partial") {
                    bgColor =
                      "bg-secondary-fixed text-primary hover:bg-secondary-fixed-dim";
                  } else if (d.status === "missed") {
                    bgColor = "bg-red-400 text-white hover:bg-red-500";
                  }

                  return (
                    <button
                      key={d.key}
                      type="button"
                      onClick={() => setSelectedDayInfo(d)}
                      className={`h-11 rounded-2xl flex flex-col items-center justify-center font-bold text-xs transition-transform hover:scale-105 cursor-pointer shadow-xs ${bgColor}`}
                    >
                      <span>{d.day}</span>
                      <span className="text-[9px] font-normal opacity-80">
                        {d.dosesTotal > 0
                          ? `${d.dosesTaken}/${d.dosesTotal}`
                          : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selectedDayInfo && (
                <div className="mt-5 p-4 rounded-2xl bg-surface-container-low border border-surface-variant/40 flex items-center justify-between text-xs animate-enter">
                  <div>
                    <span className="font-bold text-primary">
                      {selectedDayInfo.date}:{" "}
                    </span>
                    <span className="text-on-surface-variant">
                      {selectedDayInfo.dosesTotal > 0
                        ? `${selectedDayInfo.dosesTaken} of ${selectedDayInfo.dosesTotal} doses logged (${selectedDayInfo.rate}%)`
                        : "No DoseLog entries recorded on this date"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedDayInfo(null)}
                    className="text-on-surface-variant hover:text-on-surface text-xs font-bold press-scale cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8 rounded-3xl bg-surface-container-lowest shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-primary">
                    Compliance Velocity Trend
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Weekly adherence rate vs. clinical efficacy threshold (90%)
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-secondary-fixed/20 text-secondary text-xs font-bold">
                  Trend: {weeklyTrend.trendDiff >= 0 ? "+" : ""}
                  {weeklyTrend.trendDiff}%
                </span>
              </div>

              <div className="w-full h-48 relative pt-4">
                <svg
                  className="w-full h-full overflow-visible"
                  viewBox="0 0 500 150"
                >
                  <line
                    x1="0"
                    y1="30"
                    x2="500"
                    y2="30"
                    stroke="#c0c8c7"
                    strokeWidth="0.5"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="0"
                    y1="75"
                    x2="500"
                    y2="75"
                    stroke="#c0c8c7"
                    strokeWidth="0.5"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1="0"
                    y1="120"
                    x2="500"
                    y2="120"
                    stroke="#c0c8c7"
                    strokeWidth="0.5"
                    strokeDasharray="3 3"
                  />

                  <line
                    x1="0"
                    y1="40"
                    x2="500"
                    y2="40"
                    stroke="#006c50"
                    strokeWidth="1.5"
                    strokeDasharray="5 5"
                    opacity="0.6"
                  />
                  <text
                    x="495"
                    y="35"
                    fill="#006c50"
                    fontSize="9"
                    fontWeight="bold"
                    textAnchor="end"
                  >
                    Target 90%
                  </text>

                  <defs>
                    <linearGradient
                      id="areaGradient"
                      x1="0%"
                      y1="0%"
                      x2="0%"
                      y2="100%"
                    >
                      <stop
                        offset="0%"
                        stopColor="#59fdc6"
                        stopOpacity="0.4"
                      />
                      <stop
                        offset="100%"
                        stopColor="#59fdc6"
                        stopOpacity="0.0"
                      />
                    </linearGradient>
                  </defs>
                  {weeklyTrend.points.length > 0 && (
                    <>
                      <path d={weeklyTrend.areaPath} fill="url(#areaGradient)" />
                      <path
                        d={weeklyTrend.linePath}
                        fill="none"
                        stroke="#006c50"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {weeklyTrend.points.map((pt, i) => (
                        <g key={i}>
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="5"
                            fill="#ffffff"
                            stroke="#006c50"
                            strokeWidth="3"
                          />
                          <text
                            x={pt.x}
                            y={pt.y - 10}
                            fill="#0c3b3a"
                            fontSize="10"
                            fontWeight="bold"
                            textAnchor="middle"
                          >
                            {pt.val}
                          </text>
                        </g>
                      ))}
                    </>
                  )}
                </svg>
              </div>

              <div className="flex justify-between text-[11px] text-on-surface-variant font-medium mt-3 px-2">
                <span>Week 1</span>
                <span>Week 2</span>
                <span>Week 3</span>
                <span>Week 4</span>
                <span>Week 5</span>
                <span>Week 6</span>
                <span>Current</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="p-6 sm:p-8 rounded-3xl bg-surface-container-lowest shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-primary">
                    Medication Drilldown
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    {timeRange.toUpperCase()} compliance per prescription
                  </p>
                </div>
                <span className="material-symbols-outlined text-secondary text-2xl">
                  tune
                </span>
              </div>

              {drilldown.length === 0 ? (
                <div className="text-center py-6">
                  <p className="text-xs text-on-surface-variant mb-3">
                    No medications tracked yet.
                  </p>
                  <Link
                    href="/medications"
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                  >
                    Go to Medications
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  {drilldown.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-2xl bg-surface-container-low border border-surface-variant/30"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <h4 className="font-bold text-xs text-primary">
                            {item.name}
                          </h4>
                          <p className="text-[11px] text-on-surface-variant">
                            {item.dosage}
                          </p>
                        </div>
                        <div className="text-right">
                          <span className="text-sm font-bold text-secondary">
                            {item.rate}%
                          </span>
                          <p className="text-[10px] text-on-surface-variant">
                            {item.count} doses
                          </p>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className="h-full rounded-full bg-secondary"
                          style={{ width: `${item.rate}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-primary-container to-tertiary-container text-on-primary shadow-md relative overflow-hidden">
              <div className="flex items-center gap-2 mb-3">
                <span className="material-symbols-outlined text-secondary-fixed text-xl">
                  neurology
                </span>
                <span className="text-xs font-bold uppercase tracking-wider text-secondary-fixed">
                  Pharmacology AI Telemetry
                </span>
              </div>

              <h4 className="text-base font-bold text-on-primary mb-2">
                {timeOfDayInsight.headline}
              </h4>
              <p className="text-xs text-on-primary-container leading-relaxed mb-4">
                {timeOfDayInsight.body}
              </p>

              <div className="bg-white/10 rounded-2xl p-3 border border-white/10 text-xs flex items-center justify-between">
                <span className="text-on-primary font-semibold">
                  Manage Reminder Schedule
                </span>
                <Link
                  href="/schedule"
                  className="px-3 py-1 rounded-full bg-secondary-fixed text-primary font-bold text-[11px] hover:brightness-105 press-scale cursor-pointer"
                >
                  Open Schedule
                </Link>
              </div>
            </div>
          </div>
        </div>

        <DoctorSummaryModal
          isOpen={isSummaryOpen}
          onClose={() => setIsSummaryOpen(false)}
          medications={medications}
          periodLabel={`${timeRange.toUpperCase()} Adherence Window (${activeStats.rate})`}
        />
      </div>
    </AppShell>
  );
}