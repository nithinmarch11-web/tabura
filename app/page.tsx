"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ActionButton, SegmentedTabs, Spinner, ToastBanner } from "@/components/MotionUI";
import { getMedications, logDose, type DoseStatus } from "@/app/actions/medications";
import {
  checkAndEscalateCriticalDoses,
  type EscalatedCriticalDose,
} from "@/app/actions/escalations";
import {
  buildDailyDoseSlots,
  computeWeeklyAdherence,
  formatTimeLabel,
  getSnoozedDate,
  getWeekDays,
  isSameLocalDay,
  type DailyDoseSlot,
  type DbMedication,
} from "@/lib/dose-schedule";

const GRADIENT_PALETTE = [
  { from: "#59fdc6", to: "#3b82f6" },
  { from: "#fb923c", to: "#f43f5e" },
  { from: "#006c50", to: "#59fdc6" },
  { from: "#a855f7", to: "#ec4899" },
  { from: "#06b6d4", to: "#10b981" },
];

export default function DashboardPage() {
  const [medications, setMedications] = useState<DbMedication[]>([]);
  const [escalations, setEscalations] = useState<EscalatedCriticalDose[]>([]);
  const [resolvingEscalationId, setResolvingEscalationId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [today, setToday] = useState<Date | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [activeFilter, setActiveFilter] = useState<"all" | "pending" | "completed">("all");
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [isAskingAi, setIsAskingAi] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  const refreshMedications = useCallback(async () => {
    const [rows, activeEscalations] = await Promise.all([
      getMedications(),
      checkAndEscalateCriticalDoses(),
    ]);
    setMedications(rows);
    setEscalations(activeEscalations);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([getMedications(), checkAndEscalateCriticalDoses()])
      .then(([rows, activeEscalations]) => {
        if (!active) return;
        const now = new Date();
        setToday(now);
        setSelectedDate((prev) => prev ?? now);
        setMedications(rows);
        setEscalations(activeEscalations);
      })
      .catch(() => {
        if (!active) return;
        const now = new Date();
        setToday(now);
        setSelectedDate((prev) => prev ?? now);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeDate = selectedDate ?? today;

  const doses = useMemo(() => {
    if (!activeDate) return [];
    return buildDailyDoseSlots(medications, activeDate);
  }, [medications, activeDate]);

  const weekDays = useMemo(() => {
    if (!today) return [];
    return getWeekDays(today);
  }, [today]);

  const weeklyStats = useMemo(() => {
    if (!today) return { totalScheduled: 0, totalTaken: 0, percent: 0, perfectDays: 0 };
    return computeWeeklyAdherence(medications, today);
  }, [medications, today]);

  const takenCount = doses.filter((d) => d.status === "TAKEN").length;
  const totalCount = doses.length;
  const pendingCount = doses.filter(
    (d) => d.status === "PENDING" || d.status === "SNOOZED"
  ).length;
  const progressPercent = totalCount > 0 ? Math.round((takenCount / totalCount) * 100) : 0;

  const heroDose =
    doses.find((d) => d.status === "PENDING" || d.status === "SNOOZED") ??
    doses[0] ??
    null;

  const lowStockMeds = medications.filter((m) => m.stockCount <= m.lowStockAlert);
  const criticalCount = medications.filter((m) => m.isCritical).length;
  const sortedInventory = [...medications]
    .sort((a, b) => a.stockCount - b.stockCount)
    .slice(0, 3);

  const handleResolveEscalation = async (item: EscalatedCriticalDose) => {
    if (resolvingEscalationId) return;
    setResolvingEscalationId(item.doseLogId);
    try {
      await logDose({
        medicationId: item.medicationId,
        doseLogId: item.doseLogId,
        scheduledAt: item.scheduledAt,
        takenAt: new Date().toISOString(),
        status: "TAKEN",
      });
      await refreshMedications();
      showToast(`Late critical dose logged: ${item.medicationName} (${item.dosage})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to log late dose");
    } finally {
      setResolvingEscalationId(null);
    }
  };

  const handleDoseAction = async (
    slot: DailyDoseSlot,
    status: DoseStatus,
    snooze = false
  ) => {
    const busyId = `${slot.slotKey}-${snooze ? "snooze" : status}`;
    if (actionBusyKey) return;
    setActionBusyKey(busyId);
    try {
      const nextScheduledAt = snooze ? getSnoozedDate(slot, 15) : slot.scheduledAt;
      await logDose({
        medicationId: slot.medicationId,
        doseLogId: slot.doseLogId,
        scheduledAt: nextScheduledAt.toISOString(),
        takenAt: status === "TAKEN" ? new Date().toISOString() : null,
        status,
      });
      await refreshMedications();
      if (snooze) {
        showToast(`${slot.name} snoozed to ${formatTimeLabel(nextScheduledAt)}`);
      } else if (status === "TAKEN") {
        showToast(`${slot.name} (${slot.dosage}) marked as taken`);
      } else if (status === "SKIPPED") {
        showToast(`${slot.name} marked as skipped`);
      } else {
        showToast(`${slot.name} reset to pending`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to update dose log");
    } finally {
      setActionBusyKey(null);
    }
  };

  const filteredDoses = doses.filter((d) => {
    if (activeFilter === "completed") return d.status === "TAKEN";
    if (activeFilter === "pending") return d.status !== "TAKEN";
    return true;
  });

  const handleAskAi = (q?: string) => {
    const questionToAsk = q || aiQuestion;
    if (!questionToAsk || isAskingAi) return;
    setIsAskingAi(true);
    setAiResponse(null);
    if (!q) setAiQuestion("");
    setTimeout(() => {
      const medList =
        medications.length > 0
          ? medications.map((m) => `${m.name} (${m.dosage})`).join(", ")
          : "your active medications";
      if (
        questionToAsk.toLowerCase().includes("low") ||
        questionToAsk.toLowerCase().includes("refill")
      ) {
        setAiResponse(
          lowStockMeds.length > 0
            ? `Refill check: ${lowStockMeds.map((m) => `${m.name} (${m.stockCount} left)`).join(", ")} are at or below your alert threshold.`
            : `All ${medications.length} active prescriptions are above your low-stock alert threshold.`
        );
      } else {
        setAiResponse(
          `Tabura AI Telemetry: Tracking ${medications.length} active script${medications.length === 1 ? "" : "s"} (${medList}). Today's adherence is ${progressPercent}% (${takenCount}/${totalCount} doses).`
        );
      }
      setIsAskingAi(false);
    }, 450);
  };

  const headerTitle = activeDate
    ? activeDate.toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
    })
    : "Daily Overview";

  const monthYearLabel = today
    ? today.toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : "";

  const isViewingToday = today && activeDate ? isSameLocalDay(today, activeDate) : true;

  return (
    <AppShell title={headerTitle} subtitle="Daily Overview">
      <div className="flex flex-col gap-6 sm:gap-8 pb-12">
        {/* Critical Missed-Dose Caregiver Escalation Banner */}
        {escalations.length > 0 && (
          <div
            role="alert"
            className="rounded-3xl bg-gradient-to-r from-[#5f1111] via-[#7f1d1d] to-[#450a0a] text-white border border-red-400/40 p-5 sm:p-6 shadow-xl animate-enter"
          >
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="px-3 py-1 rounded-full bg-red-500 text-white text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[15px]">emergency_home</span>
                    Critical Missed-Dose Escalation ({escalations.length})
                  </span>
                  <span className="text-xs text-red-100 font-medium">
                    {escalations[0].caregiverEmail
                      ? `Caregiver alert logged for ${escalations[0].caregiverName || escalations[0].caregiverEmail}`
                      : "No caregiver email configured in Settings"}
                  </span>
                </div>

                {!escalations[0].caregiverEmail && (
                  <Link
                    href="/settings"
                    className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold"
                  >
                    Set Caregiver in Settings
                  </Link>
                )}
              </div>

              <div className="flex flex-col gap-3">
                {escalations.map((item) => (
                  <div
                    key={item.doseLogId}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/15"
                  >
                    <div>
                      <p className="text-sm sm:text-base font-bold text-white">
                        {item.medicationName} ({item.dosage}){" "}
                        <span className="text-red-200 font-semibold text-xs">
                          • Scheduled at {item.timeLabel} ({item.minutesOverdue} min overdue)
                        </span>
                      </p>
                      <p className="text-xs text-red-100/90 mt-0.5">
                        {item.instructions}
                        {item.emergencyContact ? ` • Emergency Contact: ${item.emergencyContact}` : ""}
                      </p>
                    </div>

                    <ActionButton
                      type="button"
                      onClick={() => void handleResolveEscalation(item)}
                      isLoading={resolvingEscalationId === item.doseLogId}
                      loadingLabel="Logging..."
                      disabled={resolvingEscalationId !== null}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-white text-red-900 hover:bg-red-50 font-extrabold text-xs shadow-md cursor-pointer shrink-0"
                    >
                      <span className="material-symbols-outlined text-[16px]">task_alt</span>
                      <span>Log Late Dose Now</span>
                    </ActionButton>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Top Greeting & Atmospheric Banner */}
        <div className="relative w-full rounded-3xl overflow-hidden p-6 sm:p-8 lg:p-10 bg-gradient-to-r from-[#0c3533] via-primary-container to-[#062120] text-surface-container-lowest shadow-lg">
          <div className="absolute -right-16 -top-24 w-96 h-96 rounded-full bg-secondary-fixed opacity-15 blur-3xl pointer-events-none" />
          <div className="absolute left-1/3 -bottom-20 w-80 h-80 rounded-full bg-tertiary-fixed opacity-10 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-secondary-fixed/20 text-secondary-fixed text-xs font-bold tracking-wider">
                  <span className="w-2 h-2 rounded-full bg-secondary-fixed animate-ping mr-2" />
                  ACTIVE REGIMEN
                </span>
                <span className="text-primary-fixed-dim text-xs font-medium">
                  • {medications.length} Prescription{medications.length === 1 ? "" : "s"} Synced
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-white">
                Stay on track with timely reminders
              </h1>
              <p className="text-primary-fixed-dim text-sm max-w-xl leading-relaxed">
                {totalCount > 0
                  ? `You've completed ${takenCount} of ${totalCount} doses ${isViewingToday ? "today" : "on this day"}. ${heroDose && heroDose.status !== "TAKEN"
                    ? "Your next scheduled medication is ready below."
                    : "All scheduled doses are logged."
                  }`
                  : "Add medications in your cabinet to start tracking daily doses and supply."}
              </p>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              <Link
                href="/schedule"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md text-white text-xs sm:text-sm font-semibold transition-all"
              >
                <span className="material-symbols-outlined text-[18px]">history</span>
                <span>Dose History</span>
              </Link>
              <Link
                href="/medications"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-fixed hover:bg-secondary-fixed-dim text-primary text-xs sm:text-sm font-bold shadow-md transition-all active:scale-95"
              >
                <span className="material-symbols-outlined text-[18px]">medication_liquid</span>
                <span>Cabinet View</span>
              </Link>
            </div>
          </div>
        </div>

        {/* 2-Column Split: 68% Left Main / 32% Right Utility */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* LEFT MAIN COLUMN */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            {/* Immediate Next Dose Hero Card */}
            {isLoading ? (
              <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-6 sm:p-7 shadow-xs animate-pulse space-y-4">
                <div className="h-6 w-48 bg-surface-container-high rounded-full" />
                <div className="h-14 w-full bg-surface-container-low rounded-2xl" />
                <div className="h-11 w-full bg-surface-container rounded-full" />
              </div>
            ) : heroDose ? (
              <div className="relative overflow-hidden rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-6 sm:p-7 shadow-xs">
                <div className="flex items-center justify-between gap-3 flex-wrap pb-4 border-b border-surface-container-high">
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-variant text-xs font-semibold">
                      {heroDose.status === "TAKEN" ? "Completed Dose" : "Next Scheduled Dose"}
                    </span>
                    <span className="px-3 py-1 rounded-full bg-secondary-fixed/25 text-on-secondary-container text-xs font-bold flex items-center gap-1">
                      <span className="material-symbols-outlined text-[14px]">schedule</span>
                      {heroDose.status === "SNOOZED"
                        ? `Snoozed to ${heroDose.timeLabel}`
                        : `Scheduled at ${heroDose.timeLabel}`}
                    </span>
                  </div>
                  <span className="text-on-surface-variant text-xs font-medium">
                    Dose {Math.min(takenCount + (heroDose.status === "TAKEN" ? 0 : 1), totalCount)} of {totalCount}
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-secondary-fixed/20 flex items-center justify-center shrink-0">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#ff6b6b] to-secondary-fixed flex items-center justify-center shadow-xs -rotate-45">
                        <span className="w-3 h-1 bg-white/90 rounded-full" />
                      </div>
                    </div>
                    <div>
                      <div className="flex items-baseline gap-2">
                        <h2 className="text-xl sm:text-2xl font-bold text-on-surface">
                          {heroDose.name}
                        </h2>
                        <span className="text-base font-bold text-secondary">{heroDose.dosage}</span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        {heroDose.frequency} • {heroDose.period} Regimen
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-container-low self-start sm:self-center">
                    <span className="material-symbols-outlined text-secondary text-[18px]">
                      inventory_2
                    </span>
                    <div className="flex flex-col">
                      <span className="text-xs font-bold text-on-surface">
                        {heroDose.stockCount} units left
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        {heroDose.stockCount <= heroDose.lowStockAlert
                          ? "Low stock alert"
                          : "Supply steady"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Instructions Chips */}
                <div className="flex flex-wrap items-center gap-2 pb-5">
                  <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-xs">
                    <span className="material-symbols-outlined text-[15px] text-secondary">
                      restaurant
                    </span>
                    {heroDose.instructions}
                  </span>
                  {heroDose.isCritical && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-error-container/40 text-on-error-container text-xs font-medium">
                      <span className="material-symbols-outlined text-[15px] text-error">
                        priority_high
                      </span>
                      Critical Medication
                    </span>
                  )}
                  {heroDose.status === "SKIPPED" && (
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-error-container/30 text-error text-xs font-semibold">
                      Skipped
                    </span>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="pt-4 flex flex-wrap items-center gap-3 border-t border-surface-container-high">
                  <ActionButton
                    type="button"
                    onClick={() => void handleDoseAction(heroDose, "TAKEN")}
                    isLoading={actionBusyKey === `${heroDose.slotKey}-TAKEN`}
                    loadingLabel="Logging dose..."
                    disabled={heroDose.status === "TAKEN" || actionBusyKey !== null}
                    className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 py-3 px-6 rounded-full font-bold text-sm shadow-xs cursor-pointer ${heroDose.status === "TAKEN"
                        ? "bg-surface-container text-secondary cursor-default"
                        : "bg-secondary text-on-secondary hover:bg-secondary/90"
                      }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">
                      {heroDose.status === "TAKEN" ? "task_alt" : "check_circle"}
                    </span>
                    <span>
                      {heroDose.status === "TAKEN" ? "Marked as Taken!" : "Mark as Taken Now"}
                    </span>
                  </ActionButton>
                  <button
                    type="button"
                    disabled={heroDose.status === "TAKEN" || actionBusyKey !== null}
                    onClick={() => void handleDoseAction(heroDose, "PENDING", true)}
                    className="inline-flex items-center justify-center gap-1.5 py-3 px-5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-sm font-semibold press-scale cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">snooze</span>
                    <span>Snooze 15m</span>
                  </button>
                  <button
                    type="button"
                    disabled={heroDose.status === "TAKEN" || heroDose.status === "SKIPPED" || actionBusyKey !== null}
                    onClick={() => void handleDoseAction(heroDose, "SKIPPED")}
                    className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-full bg-surface-container hover:bg-error-container/30 text-on-surface-variant hover:text-error text-sm font-semibold press-scale cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[18px]">block</span>
                    <span>Skip</span>
                  </button>
                  <Link
                    href="/medications"
                    className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant press-scale"
                    title="View medication details"
                  >
                    <span className="material-symbols-outlined text-[20px]">info</span>
                  </Link>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-8 shadow-xs text-center">
                <h2 className="text-xl font-bold text-primary mb-1">No Medications Scheduled</h2>
                <p className="text-xs text-on-surface-variant mb-4">
                  Add your prescriptions in Cabinet View to generate your daily dose schedule.
                </p>
                <Link
                  href="/medications"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold shadow-xs"
                >
                  <span className="material-symbols-outlined text-base">add_circle</span>
                  <span>Go to My Medications</span>
                </Link>
              </div>
            )}

            {/* 3 Quick Metric Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Card 1: Today's Progress */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                      Today&apos;s Progress
                    </span>
                    <span className="w-8 h-8 rounded-full bg-secondary-fixed/20 text-secondary flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]">fact_check</span>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-bold text-on-surface">
                      {takenCount} of {totalCount}
                    </span>
                    <span className="text-sm font-bold text-secondary">{progressPercent}%</span>
                  </div>
                  <div className="w-full bg-surface-container-high rounded-full h-2 overflow-hidden mb-2">
                    <div
                      className="bg-secondary h-full rounded-full transition-all duration-500"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                </div>
                <span className="text-xs text-on-surface-variant font-medium">
                  {pendingCount} dose{pendingCount === 1 ? "" : "s"} remaining
                </span>
              </div>

              {/* Card 2: Weekly Adherence */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                      Weekly Adherence
                    </span>
                    <span className="w-8 h-8 rounded-full bg-primary-fixed/40 text-primary flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]">verified</span>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-bold text-on-surface">
                      {weeklyStats.percent}%
                    </span>
                    <span className="text-[11px] font-bold text-secondary bg-secondary-fixed/20 px-2 py-0.5 rounded-full">
                      {weeklyStats.totalTaken}/{weeklyStats.totalScheduled} doses
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 mb-1 text-sm font-bold text-on-surface">
                    <span>🔥</span>
                    <span>
                      {weeklyStats.perfectDays}-Day Complete
                    </span>
                  </div>
                </div>
                <span className="text-xs text-on-surface-variant font-medium">
                  Current week adherence
                </span>
              </div>

              {/* Card 3: Active Medications */}
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-5 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                      Active Regimen
                    </span>
                    <span className="w-8 h-8 rounded-full bg-surface-container text-on-surface-variant flex items-center justify-center">
                      <span className="material-symbols-outlined text-[18px]">pill</span>
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between mb-2">
                    <span className="text-2xl font-bold text-on-surface">
                      {medications.length} Active
                    </span>
                    <span className="text-xs text-on-surface-variant font-medium">
                      {totalCount} daily slots
                    </span>
                  </div>
                  <div className="flex items-center gap-1 flex-wrap mb-2">
                    <span className="px-2 py-0.5 rounded-md bg-surface-container text-[11px] font-medium text-on-surface-variant">
                      Critical ({criticalCount})
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-surface-container text-[11px] font-medium text-on-surface-variant">
                      Low Stock ({lowStockMeds.length})
                    </span>
                  </div>
                </div>
                <span className="text-xs text-on-surface-variant font-medium">
                  Synced with SQLite cabinet
                </span>
              </div>
            </div>

            {/* Today's Full Schedule Timeline */}
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[22px]">
                    calendar_today
                  </span>
                  <h2 className="text-lg font-bold text-on-surface">
                    {isViewingToday ? "Today's Schedule" : "Selected Day Schedule"}
                  </h2>
                </div>
                <SegmentedTabs
                  value={activeFilter}
                  onChange={setActiveFilter}
                  containerClassName="p-1 bg-surface-container rounded-full"
                  pillClassName="bg-primary shadow-xs"
                  buttonClassName="px-3 py-1 text-xs font-semibold"
                  items={[
                    { id: "all", label: `All (${totalCount})` },
                    { id: "pending", label: `Pending (${totalCount - takenCount})` },
                    { id: "completed", label: `Completed (${takenCount})` },
                  ]}
                />
              </div>

              {/* Doses List */}
              <div key={activeFilter} className="flex flex-col gap-3 animate-enter">
                {filteredDoses.length === 0 ? (
                  <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-6 text-center text-xs text-on-surface-variant">
                    {totalCount === 0
                      ? "No scheduled doses yet. Add a medication in Cabinet View."
                      : "No doses match this filter."}
                  </div>
                ) : (
                  filteredDoses.map((dose, idx) => {
                    const colors = GRADIENT_PALETTE[idx % GRADIENT_PALETTE.length];
                    const isNextDue = heroDose?.slotKey === dose.slotKey && dose.status !== "TAKEN";

                    return (
                      <div
                        key={dose.slotKey}
                        className={`w-full rounded-2xl bg-surface-container-lowest border p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all ${dose.status === "TAKEN"
                            ? "border-outline-variant/30 opacity-80"
                            : isNextDue
                              ? "border-2 border-secondary/40 ring-1 ring-secondary/20"
                              : "border-outline-variant/40"
                          }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <div className="w-11 h-11 rounded-xl bg-surface-container flex items-center justify-center shrink-0">
                            <span
                              className="w-5 h-2.5 rounded-full shadow-xs -rotate-45"
                              style={{
                                background: `linear-gradient(to right, ${colors.from}, ${colors.to})`,
                              }}
                            />
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-on-surface text-base">{dose.name}</span>
                              <span className="text-xs font-semibold text-secondary">
                                {dose.dosage}
                              </span>
                              {dose.status === "SNOOZED" && (
                                <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                                  SNOOZED
                                </span>
                              )}
                              {dose.status === "SKIPPED" && (
                                <span className="text-[10px] font-bold text-error bg-error-container/40 px-2 py-0.5 rounded-full">
                                  SKIPPED
                                </span>
                              )}
                              {isNextDue && dose.status === "PENDING" && (
                                <span className="text-[10px] font-bold text-secondary bg-secondary-fixed/20 px-2 py-0.5 rounded-full">
                                  DUE NEXT
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-on-surface-variant">
                              {dose.frequency} • {dose.period} • {dose.timeLabel}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center flex-wrap">
                          <span className="px-3 py-1 rounded-full bg-surface-container text-on-surface-variant text-xs font-medium">
                            {dose.instructions}
                          </span>

                          {dose.status !== "TAKEN" && (
                            <>
                              <button
                                type="button"
                                disabled={actionBusyKey !== null}
                                onClick={() => void handleDoseAction(dose, "PENDING", true)}
                                title="Snooze 15 minutes"
                                className="px-3 py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold press-scale cursor-pointer disabled:opacity-50"
                              >
                                Snooze
                              </button>
                              {dose.status !== "SKIPPED" && (
                                <button
                                  type="button"
                                  disabled={actionBusyKey !== null}
                                  onClick={() => void handleDoseAction(dose, "SKIPPED")}
                                  title="Skip this dose"
                                  className="px-3 py-1.5 rounded-full bg-surface-container hover:bg-error-container/30 text-on-surface-variant hover:text-error text-xs font-semibold press-scale cursor-pointer disabled:opacity-50"
                                >
                                  Skip
                                </button>
                              )}
                            </>
                          )}

                          <button
                            type="button"
                            disabled={actionBusyKey !== null}
                            onClick={() =>
                              void handleDoseAction(
                                dose,
                                dose.status === "TAKEN" ? "PENDING" : "TAKEN"
                              )
                            }
                            className={`px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 shadow-xs press-scale cursor-pointer disabled:opacity-50 ${dose.status === "TAKEN"
                                ? "bg-secondary-fixed/30 text-on-secondary-container hover:bg-secondary-fixed/50"
                                : "bg-secondary text-on-secondary hover:bg-secondary/90"
                              }`}
                          >
                            <span className="material-symbols-outlined text-[16px]">
                              {dose.status === "TAKEN" ? "check" : "radio_button_unchecked"}
                            </span>
                            <span>
                              {dose.status === "TAKEN"
                                ? `Taken (${dose.takenAt ? formatTimeLabel(dose.takenAt) : "Logged"})`
                                : "Mark Taken"}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* RIGHT UTILITY PANEL */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* 7-Day Interactive Timeline Calendar */}
            <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[20px]">
                    date_range
                  </span>
                  <span className="font-bold text-on-surface text-base">Weekly Overview</span>
                </div>
                <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider">
                  {monthYearLabel}
                </span>
              </div>

              {/* 7-Day Carousel Pills */}
              <div className="grid grid-cols-7 gap-1.5 text-center mb-4">
                {weekDays.map((item) => {
                  const isCurrent = activeDate ? isSameLocalDay(item.date, activeDate) : false;
                  const daySlots = buildDailyDoseSlots(medications, item.date);
                  const complete =
                    daySlots.length > 0 && daySlots.every((s) => s.status === "TAKEN");

                  return (
                    <button
                      key={item.date.toISOString()}
                      type="button"
                      onClick={() => setSelectedDate(item.date)}
                      className={`flex flex-col items-center py-2.5 px-1 rounded-2xl press-scale cursor-pointer ${isCurrent
                          ? "bg-primary-container text-white shadow-md -translate-y-0.5"
                          : "bg-surface-container-low hover:bg-surface-container text-on-surface"
                        }`}
                    >
                      <span
                        className={`text-[11px] font-bold ${isCurrent ? "text-primary-fixed-dim" : "text-on-surface-variant"
                          }`}
                      >
                        {item.day}
                      </span>
                      <span className="text-sm font-bold my-1">{item.dateNum}</span>
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${isCurrent
                            ? "bg-secondary-fixed shadow-[0_0_8px_rgba(89,253,198,0.9)]"
                            : complete
                              ? "bg-secondary"
                              : "bg-outline-variant"
                          }`}
                      />
                    </button>
                  );
                })}
              </div>

              <div className="p-3 rounded-2xl bg-surface-container flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-on-surface font-semibold">
                  <span className="material-symbols-outlined text-secondary text-[18px]">
                    thumb_up
                  </span>
                  <span>
                    {weeklyStats.totalTaken}/{weeklyStats.totalScheduled} Doses Taken This Week
                  </span>
                </div>
                <span className="font-bold text-secondary">{weeklyStats.percent}% Complete</span>
              </div>
            </div>

            {/* Tabura AI Assistant Widget */}
            <div className="rounded-3xl bg-gradient-to-b from-primary-container to-[#041e1d] text-surface-container-lowest p-5 shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between mb-3">
                <span className="px-2.5 py-1 rounded-full bg-white/10 text-secondary-fixed text-xs font-semibold flex items-center gap-1">
                  <span className="material-symbols-outlined text-[14px]">auto_awesome</span>
                  Tabura AI Helper
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-secondary-fixed animate-pulse" />
              </div>

              <div className="flex flex-col items-center text-center my-3">
                <div className="w-14 h-14 rounded-full bg-gradient-to-tr from-secondary-fixed via-primary-fixed to-surface-container-lowest shadow-[0_0_20px_rgba(89,253,198,0.4)] flex items-center justify-center mb-2.5">
                  <div className="w-8 h-8 rounded-full bg-primary-container flex items-center justify-center text-white">
                    <span className="material-symbols-outlined text-[18px]">psychology</span>
                  </div>
                </div>
                <h3 className="font-bold text-white text-base">How are you feeling today?</h3>
                <p className="text-xs text-primary-fixed-dim mt-1 max-w-xs leading-relaxed">
                  {heroDose
                    ? `Next up: ${heroDose.name} (${heroDose.dosage}) at ${heroDose.timeLabel} — ${heroDose.instructions}.`
                    : "Add prescriptions to receive personalized regimen reminders."}
                </p>
              </div>

              {isAskingAi ? (
                <div className="p-3 rounded-xl bg-white/10 border border-white/10 space-y-2 mb-3 animate-enter" aria-busy="true">
                  <div className="skeleton-box-dark h-3 w-3/4 rounded-md" />
                  <div className="skeleton-box-dark h-3 w-1/2 rounded-md" />
                </div>
              ) : aiResponse ? (
                <div className="p-3 rounded-xl bg-white/10 border border-white/10 text-xs text-white leading-relaxed mb-3 animate-enter">
                  {aiResponse}
                </div>
              ) : null}

              {/* Suggestion buttons */}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={isAskingAi}
                  onClick={() => handleAskAi("Do any medications need a low-stock refill?")}
                  className="w-full text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-xs text-surface-container-lowest font-medium flex items-center justify-between press-scale cursor-pointer disabled:opacity-60"
                >
                  <span>Check low-stock refill status</span>
                  <span className="material-symbols-outlined text-[14px] text-secondary-fixed">
                    arrow_forward
                  </span>
                </button>
                <Link
                  href="/adherence"
                  className="w-full text-left px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-xs text-surface-container-lowest font-medium flex items-center justify-between press-scale"
                >
                  <span>View adherence analytics</span>
                  <span className="material-symbols-outlined text-[14px] text-secondary-fixed">
                    arrow_forward
                  </span>
                </Link>
              </div>

              {/* Input */}
              <div className="mt-3.5 flex items-center gap-2">
                <input
                  type="text"
                  value={aiQuestion}
                  onChange={(e) => setAiQuestion(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleAskAi()}
                  placeholder="Ask Tabura AI anything..."
                  className="flex-1 bg-white/10 text-xs text-white placeholder:text-primary-fixed-dim rounded-full py-2 px-3.5 focus:outline-none focus:ring-1 focus:ring-secondary-fixed"
                />
                <button
                  type="button"
                  disabled={isAskingAi || !aiQuestion.trim()}
                  onClick={() => handleAskAi()}
                  aria-label="Send question to Tabura AI"
                  className="w-8 h-8 rounded-full bg-secondary-fixed hover:bg-secondary-fixed-dim text-primary flex items-center justify-center press-scale shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isAskingAi ? (
                    <Spinner className="w-4 h-4 text-primary" />
                  ) : (
                    <span className="material-symbols-outlined text-[16px] font-bold">send</span>
                  )}
                </button>
              </div>
            </div>

            {/* Medication Inventory & Refill Alerts */}
            <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary text-[20px]">
                    inventory_2
                  </span>
                  <span className="font-bold text-on-surface text-base">Medication Inventory</span>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-bold ${lowStockMeds.length > 0
                      ? "bg-error-container text-on-error-container"
                      : "bg-secondary-fixed/20 text-secondary"
                    }`}
                >
                  {lowStockMeds.length} Low
                </span>
              </div>

              <div className="flex flex-col gap-3">
                {sortedInventory.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    No inventory items yet.
                  </p>
                ) : (
                  sortedInventory.map((med) => {
                    const isLow = med.stockCount <= med.lowStockAlert;
                    const supplyTotal = Math.max(med.stockCount, 30);
                    const pct = Math.min(100, Math.round((med.stockCount / supplyTotal) * 100));
                    return (
                      <div
                        key={med.id}
                        className={`p-3 rounded-xl flex flex-col gap-2 ${isLow
                            ? "bg-error-container/15 border border-error/20"
                            : "bg-surface-container-low"
                          }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`w-2 h-2 rounded-full ${isLow ? "bg-error" : "bg-secondary"
                                }`}
                            />
                            <span className="text-xs font-bold text-on-surface">
                              {med.name} {med.dosage}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-bold ${isLow ? "text-error" : "text-on-surface-variant font-semibold"
                              }`}
                          >
                            {med.stockCount} units left
                          </span>
                        </div>
                        <div
                          className={`w-full rounded-full h-1.5 overflow-hidden ${isLow ? "bg-error-container/40" : "bg-surface-container-high"
                            }`}
                        >
                          <div
                            className={`h-full rounded-full ${isLow ? "bg-error" : "bg-secondary"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-on-surface-variant">
                            Alert at {med.lowStockAlert} units
                          </span>
                          <Link
                            href={isLow ? "/refills" : "/medications"}
                            className={`px-3 py-1 rounded-full text-xs font-bold transition-opacity ${isLow
                                ? "bg-error text-on-error hover:opacity-90"
                                : "text-secondary font-medium hover:underline"
                              }`}
                          >
                            {isLow ? "Request Refill" : "View Details"}
                          </Link>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>

        <ToastBanner
          message={toastMsg}
          subtitle="Synchronized with your medication log"
          onDismiss={() => setToastMsg(null)}
        />
      </div>
    </AppShell>
  );
}