"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ActionButton, ToastBanner } from "@/components/MotionUI";
import {
  getMedications,
  logDose,
  type DoseStatus,
} from "@/app/actions/medications";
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

const PERIOD_ICONS: Record<DailyDoseSlot["period"], string> = {
  Morning: "wb_twilight",
  Midday: "light_mode",
  Afternoon: "medication_liquid",
  Evening: "dark_mode",
  Bedtime: "bedtime",
};

function isPrnFrequency(frequency: string): boolean {
  const lower = frequency.toLowerCase();
  return lower.includes("prn") || lower.includes("as needed");
}

export default function SchedulePage() {
  const [medications, setMedications] = useState<DbMedication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [today, setToday] = useState<Date | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);

  const [glasses, setGlasses] = useState([
    true,
    true,
    true,
    true,
    false,
    false,
    false,
    false,
  ]);
  const [selectedMood, setSelectedMood] = useState("Normal");
  const [clinicalNote, setClinicalNote] = useState("");
  const [noteSaved, setNoteSaved] = useState(false);
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const noteSaveTimerRef = useRef<number | null>(null);
  const noteResetTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg(null);
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (noteSaveTimerRef.current !== null) {
        window.clearTimeout(noteSaveTimerRef.current);
      }
      if (noteResetTimerRef.current !== null) {
        window.clearTimeout(noteResetTimerRef.current);
      }
    };
  }, []);

  const refreshMedications = useCallback(async () => {
    const rows = await getMedications();
    setMedications(rows);
  }, []);

  useEffect(() => {
    let active = true;
    getMedications()
      .then((rows) => {
        if (!active) return;
        const now = new Date();
        setToday(now);
        setSelectedDate((prev) => prev ?? now);
        setMedications(rows);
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

  const days = useMemo(() => {
    if (!today) return [];
    return getWeekDays(today);
  }, [today]);

  const scheduledMedications = useMemo(
    () => medications.filter((m) => !isPrnFrequency(m.frequency)),
    [medications]
  );

  const prnMedications = useMemo(
    () => medications.filter((m) => isPrnFrequency(m.frequency)),
    [medications]
  );

  const dayDoses = useMemo(() => {
    if (!activeDate) return [];
    return buildDailyDoseSlots(scheduledMedications, activeDate);
  }, [scheduledMedications, activeDate]);

  const weeklyStats = useMemo(() => {
    if (!today) {
      return { totalScheduled: 0, totalTaken: 0, percent: 0, perfectDays: 0 };
    }
    return computeWeeklyAdherence(scheduledMedications, today);
  }, [scheduledMedications, today]);

  const totalDosesToday = dayDoses.length;
  const takenCount = dayDoses.filter((d) => d.status === "TAKEN").length;
  const adherencePercent =
    totalDosesToday > 0 ? Math.round((takenCount / totalDosesToday) * 100) : 0;

  const spotlightDose =
    dayDoses.find((d) => d.status === "PENDING" || d.status === "SNOOZED") ??
    null;

  const toggleGlass = (index: number) => {
    const updated = [...glasses];
    updated[index] = !updated[index];
    setGlasses(updated);
  };

  const addGlass = () => {
    const firstEmpty = glasses.findIndex((g) => !g);
    if (firstEmpty !== -1) {
      const updated = [...glasses];
      updated[firstEmpty] = true;
      setGlasses(updated);
    }
  };

  const handleDoseAction = async (
    slot: DailyDoseSlot,
    status: DoseStatus,
    snooze = false
  ) => {
    if (actionBusyKey) return;
    const busyKey = `${slot.slotKey}-${snooze ? "snooze" : status}`;
    setActionBusyKey(busyKey);

    try {
      const nextScheduledAt = snooze
        ? getSnoozedDate(slot, 15)
        : slot.scheduledAt;
      await logDose({
        medicationId: slot.medicationId,
        doseLogId: slot.doseLogId,
        scheduledAt: nextScheduledAt.toISOString(),
        takenAt: status === "TAKEN" ? new Date().toISOString() : null,
        status,
      });
      await refreshMedications();

      if (snooze) {
        showToast(
          `${slot.name} (${slot.dosage}) snoozed 15m to ${formatTimeLabel(nextScheduledAt)}`
        );
      } else if (status === "TAKEN") {
        showToast(`${slot.name} (${slot.dosage}) logged as taken`);
      } else if (status === "SKIPPED") {
        showToast(`${slot.name} (${slot.dosage}) marked as skipped`);
      } else {
        showToast(`${slot.name} (${slot.dosage}) restored to pending`);
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Unable to update dose log"
      );
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleLogPrn = async (med: DbMedication) => {
    const busyKey = `prn-${med.id}`;
    if (actionBusyKey) return;
    setActionBusyKey(busyKey);
    try {
      await logDose({
        medicationId: med.id,
        status: "TAKEN",
      });
      await refreshMedications();
      showToast(`Logged PRN dose of ${med.name} (${med.dosage})`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Unable to log PRN dose");
    } finally {
      setActionBusyKey(null);
    }
  };

  const handleSaveNote = () => {
    if ((!clinicalNote.trim() && !selectedMood) || isSavingNote) return;
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    if (noteResetTimerRef.current !== null) {
      window.clearTimeout(noteResetTimerRef.current);
    }

    setIsSavingNote(true);
    noteSaveTimerRef.current = window.setTimeout(() => {
      noteSaveTimerRef.current = null;
      setIsSavingNote(false);
      setNoteSaved(true);
      showToast(`Wellbeing note saved (${selectedMood})`);
      noteResetTimerRef.current = window.setTimeout(() => {
        setNoteSaved(false);
        noteResetTimerRef.current = null;
      }, 3000);
    }, 300);
  };

  const dateHeadline = activeDate
    ? activeDate.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    })
    : "Loading schedule...";

  const lowStockCount = medications.filter(
    (m) => m.stockCount <= m.lowStockAlert
  ).length;

  return (
    <AppShell
      title="Daily Schedule"
      subtitle="Serene Pulse • Timely doses preserve biological rhythm"
    >
      <div className="flex flex-col w-full relative">
        <div className="absolute -top-20 left-1/4 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
        <div className="absolute top-48 right-10 w-80 h-80 rounded-full bg-secondary/10 blur-3xl pointer-events-none -z-10" />

        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-6 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold tracking-wider uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary" />
                Daily Regimen Overview
              </span>
              <span className="text-on-surface-variant text-xs">•</span>
              <span className="text-on-surface-variant text-xs">
                {dateHeadline}
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
              {today && activeDate && isSameLocalDay(today, activeDate)
                ? "Today's Schedule"
                : "Regimen Schedule"}
            </h1>
            <p className="text-sm sm:text-base text-on-surface-variant mt-1">
              Keep steady. Timely doses preserve your biological rhythm and
              therapeutic balance.
            </p>
          </div>

          <div className="bg-surface-container-lowest p-1.5 rounded-full shadow-[0_4px_20px_rgba(12,59,58,0.06)] flex items-center gap-1.5 overflow-x-auto max-w-full border border-surface-variant/40">
            {days.map((item) => {
              const isSelected = activeDate
                ? isSameLocalDay(item.date, activeDate)
                : false;
              return (
                <button
                  key={item.date.toISOString()}
                  type="button"
                  onClick={() => setSelectedDate(item.date)}
                  className={`w-11 h-14 rounded-full flex flex-col items-center justify-center press-scale cursor-pointer ${isSelected
                    ? "bg-primary text-on-primary shadow-md scale-105"
                    : "text-on-surface-variant hover:bg-surface-container-high"
                    }`}
                >
                  <span
                    className={`text-xs font-medium ${isSelected ? "text-secondary-fixed font-bold" : ""
                      }`}
                  >
                    {item.day}
                  </span>
                  <span className="text-sm font-bold">{item.dateNum}</span>
                  {item.isToday && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected
                        ? "bg-secondary-fixed shadow-[0_0_8px_rgba(89,253,198,0.9)]"
                        : "bg-secondary"
                        }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="w-full bg-gradient-to-r from-primary-container via-tertiary-container to-primary-container text-on-primary rounded-3xl p-6 sm:p-8 shadow-[0_18px_36px_-8px_rgba(8,40,39,0.28)] mb-8 relative overflow-hidden">
          <div className="absolute right-0 top-0 bottom-0 w-1/3 opacity-10 pointer-events-none flex items-center justify-end pr-8">
            <span className="material-symbols-outlined text-[200px]">pill</span>
          </div>

          <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
              <div className="relative w-24 h-24 flex items-center justify-center flex-shrink-0">
                <svg className="w-full h-full -rotate-90" viewBox="0 0 100 100">
                  <circle
                    className="text-white/20"
                    cx="50"
                    cy="50"
                    fill="none"
                    r="42"
                    stroke="currentColor"
                    strokeWidth="8"
                  />
                  <circle
                    className="text-secondary-fixed transition-all duration-700 ease-out"
                    cx="50"
                    cy="50"
                    fill="none"
                    r="42"
                    stroke="currentColor"
                    strokeDasharray="263.89"
                    strokeDashoffset={
                      263.89 - (263.89 * adherencePercent) / 100
                    }
                    strokeLinecap="round"
                    strokeWidth="8"
                  />
                </svg>
                <div className="absolute flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-black text-on-primary leading-none">
                    {adherencePercent}
                    <span className="text-secondary-fixed text-sm">%</span>
                  </span>
                  <span className="text-[10px] text-on-primary-container font-semibold tracking-wider uppercase mt-0.5">
                    Adherence
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className="px-3 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary-fixed text-xs font-bold">
                    {takenCount} of {totalDosesToday} Taken
                  </span>
                  <span className="text-xs text-on-primary-container">
                    {spotlightDose
                      ? `${spotlightDose.period} dose ${spotlightDose.status === "SNOOZED"
                        ? "snoozed"
                        : "pending"
                      }`
                      : totalDosesToday > 0
                        ? "All scheduled doses handled"
                        : "No timed doses scheduled"}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-on-primary mt-1 tracking-tight">
                  {spotlightDose
                    ? `${spotlightDose.name} (${spotlightDose.dosage}) Due`
                    : totalDosesToday > 0
                      ? "Great Progress! On Track"
                      : "Build Your Daily Schedule"}
                </h2>
                <p className="text-sm text-on-primary-container max-w-lg mt-0.5">
                  {spotlightDose
                    ? `${spotlightDose.instructions} • Scheduled for ${spotlightDose.timeLabel}.`
                    : totalDosesToday > 0
                      ? "You are maintaining steady therapeutic levels across your active medications."
                      : "Add prescriptions in My Medications to populate your timeline."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-white/10 pt-4 lg:pt-0">
              <div className="text-left sm:text-right">
                <span className="text-[11px] text-on-primary-container uppercase font-semibold block tracking-wider">
                  Weekly Complete
                </span>
                <span className="text-lg font-black text-on-primary flex items-center gap-1">
                  <span className="material-symbols-outlined text-secondary-fixed text-xl">
                    local_fire_department
                  </span>
                  {weeklyStats.perfectDays} Day
                  {weeklyStats.perfectDays === 1 ? "" : "s"}
                </span>
              </div>

              {spotlightDose ? (
                <ActionButton
                  type="button"
                  isLoading={actionBusyKey === `${spotlightDose.slotKey}-TAKEN`}
                  loadingLabel="Logging..."
                  disabled={actionBusyKey !== null}
                  onClick={() => void handleDoseAction(spotlightDose, "TAKEN")}
                  className="px-6 py-3 rounded-full bg-secondary-fixed text-primary font-bold shadow-[0_4px_18px_rgba(89,253,198,0.4)] hover:brightness-105 flex items-center gap-2 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-xl">
                    check_circle
                  </span>
                  <span>Take Due Dose</span>
                </ActionButton>
              ) : (
                <div className="px-5 py-2.5 rounded-full bg-secondary/30 text-secondary-fixed flex items-center gap-2 font-semibold text-sm animate-enter">
                  <span className="material-symbols-outlined text-lg">
                    done_all
                  </span>
                  <span>
                    {totalDosesToday > 0
                      ? "All Doses Completed"
                      : "No Pending Doses"}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <section className="lg:col-span-8 flex flex-col gap-4">
            {isLoading ? (
              <div className="space-y-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-surface-variant/30 animate-pulse h-28"
                  />
                ))}
              </div>
            ) : dayDoses.length === 0 && prnMedications.length === 0 ? (
              <div className="bg-surface-container-lowest rounded-2xl p-8 shadow-sm border border-surface-variant/30 text-center">
                <div className="w-12 h-12 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center mx-auto mb-3">
                  <span className="material-symbols-outlined text-2xl">
                    medication
                  </span>
                </div>
                <h3 className="text-lg font-bold text-primary mb-1">
                  No Medications Scheduled
                </h3>
                <p className="text-xs text-on-surface-variant mb-5">
                  Add a medication in your Digital Medicine Cabinet to track
                  doses on this timeline.
                </p>
                <Link
                  href="/medications"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm"
                >
                  <span className="material-symbols-outlined text-base">
                    add_circle
                  </span>
                  <span>Add Medication</span>
                </Link>
              </div>
            ) : (
              <>
                {dayDoses.map((slot) => {
                  const isSpotlight = spotlightDose?.slotKey === slot.slotKey;
                  const icon = PERIOD_ICONS[slot.period];

                  if (isSpotlight) {
                    return (
                      <div
                        key={slot.slotKey}
                        className={`rounded-2xl p-6 transition-all relative overflow-hidden ${slot.status === "SNOOZED"
                          ? "bg-amber-50/70 border border-amber-300 shadow-sm"
                          : "bg-surface-container-lowest shadow-[0_12px_28px_rgba(12,59,58,0.08)] ring-2 ring-secondary-fixed"
                          }`}
                      >
                        <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-secondary-fixed/20 blur-xl pointer-events-none" />

                        <div className="flex items-center justify-between gap-2 mb-4">
                          <div className="flex items-center gap-2">
                            {slot.status === "PENDING" && (
                              <span className="w-3 h-3 rounded-full bg-secondary-fixed animate-ping" />
                            )}
                            <span className="text-xs uppercase tracking-wider text-secondary font-extrabold">
                              {slot.period} •{" "}
                              {slot.status === "SNOOZED"
                                ? "Snoozed"
                                : "Due Next"}{" "}
                              ({slot.timeLabel})
                            </span>
                          </div>
                          <span
                            className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${slot.status === "SNOOZED"
                              ? "bg-amber-100 text-amber-800"
                              : "bg-secondary-container text-on-secondary-container"
                              }`}
                          >
                            {slot.status === "SNOOZED"
                              ? "Snoozed 15 min"
                              : "Pending Log"}
                          </span>
                        </div>

                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
                          <div className="flex items-center gap-4">
                            <div className="w-14 h-14 rounded-2xl bg-secondary-fixed/30 text-primary flex items-center justify-center flex-shrink-0 shadow-inner">
                              <span className="material-symbols-outlined text-3xl">
                                {icon}
                              </span>
                            </div>
                            <div>
                              <h3 className="text-xl font-bold text-primary tracking-tight">
                                {slot.name}
                              </h3>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface text-xs font-medium">
                                  {slot.dosage}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface text-xs font-medium">
                                  {slot.frequency}
                                </span>
                                <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface text-xs font-medium">
                                  {slot.instructions}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="hidden sm:flex items-center gap-3 bg-surface-container-low px-4 py-2 rounded-2xl border border-surface-variant/40">
                            <span className="material-symbols-outlined text-secondary text-2xl">
                              inventory_2
                            </span>
                            <div className="text-xs">
                              <p className="font-bold text-on-surface">
                                {slot.stockCount} units left
                              </p>
                              <p className="text-on-surface-variant">
                                {slot.stockCount <= slot.lowStockAlert
                                  ? "Low supply alert"
                                  : "Stock healthy"}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-outline-variant/20">
                          <ActionButton
                            type="button"
                            isLoading={
                              actionBusyKey === `${slot.slotKey}-TAKEN`
                            }
                            loadingLabel="Logging..."
                            disabled={actionBusyKey !== null}
                            onClick={() => void handleDoseAction(slot, "TAKEN")}
                            className="flex-1 min-w-[140px] h-11 rounded-full bg-primary text-on-primary font-bold hover:bg-primary-container flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-secondary-fixed text-lg">
                              check_circle
                            </span>
                            <span>Take Dose</span>
                          </ActionButton>
                          <button
                            type="button"
                            disabled={actionBusyKey !== null}
                            onClick={() =>
                              void handleDoseAction(slot, "PENDING", true)
                            }
                            className="px-5 h-11 rounded-full bg-surface-container text-on-surface hover:bg-surface-container-high text-sm font-semibold flex items-center gap-2 press-scale cursor-pointer disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-base">
                              snooze
                            </span>
                            <span>Snooze 15m</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyKey !== null}
                            onClick={() =>
                              void handleDoseAction(slot, "SKIPPED")
                            }
                            className="px-4 h-11 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/20 text-sm font-semibold flex items-center gap-1 press-scale cursor-pointer disabled:opacity-50"
                          >
                            <span className="material-symbols-outlined text-base">
                              block
                            </span>
                            <span>Skip</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      key={slot.slotKey}
                      className="bg-surface-container-lowest rounded-2xl p-5 shadow-sm border border-surface-variant/30 hover:shadow-md transition-shadow relative overflow-hidden"
                    >
                      {slot.status === "TAKEN" && (
                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-secondary" />
                      )}
                      {slot.status === "SNOOZED" && (
                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-amber-500" />
                      )}
                      {slot.status === "SKIPPED" && (
                        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-error" />
                      )}

                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pl-2">
                        <div className="flex items-start gap-4">
                          <div
                            className={`w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 ${slot.status === "TAKEN"
                              ? "bg-secondary/10 text-secondary"
                              : "bg-surface-container text-on-surface-variant"
                              }`}
                          >
                            <span className="material-symbols-outlined text-2xl">
                              {icon}
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-xs uppercase tracking-wider font-bold ${slot.status === "TAKEN"
                                  ? "text-secondary"
                                  : "text-on-surface-variant"
                                  }`}
                              >
                                {slot.period} • {slot.timeLabel}
                              </span>
                              {slot.status === "TAKEN" && (
                                <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-xs font-semibold flex items-center gap-1">
                                  <span className="material-symbols-outlined text-xs">
                                    check
                                  </span>{" "}
                                  Taken{" "}
                                  {slot.takenAt
                                    ? formatTimeLabel(slot.takenAt)
                                    : "Logged"}
                                </span>
                              )}
                              {slot.status === "SNOOZED" && (
                                <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-xs font-semibold">
                                  Snoozed 15m
                                </span>
                              )}
                              {slot.status === "SKIPPED" && (
                                <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-xs font-semibold">
                                  Skipped
                                </span>
                              )}
                              {slot.status === "PENDING" && (
                                <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold">
                                  Scheduled
                                </span>
                              )}
                            </div>
                            <h3 className="text-lg font-bold text-on-surface mt-0.5">
                              {slot.name}
                            </h3>
                            <p className="text-sm text-on-surface-variant">
                              {slot.dosage} • {slot.frequency} •{" "}
                              {slot.instructions}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap justify-end">
                          {slot.status === "TAKEN" ||
                            slot.status === "SKIPPED" ? (
                            <button
                              type="button"
                              disabled={actionBusyKey !== null}
                              onClick={() =>
                                void handleDoseAction(slot, "PENDING")
                              }
                              className="px-4 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold press-scale cursor-pointer disabled:opacity-50"
                            >
                              Undo
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                disabled={actionBusyKey !== null}
                                onClick={() =>
                                  void handleDoseAction(slot, "TAKEN")
                                }
                                className="px-4 py-2 rounded-full bg-primary text-on-primary hover:bg-primary-container text-xs font-bold press-scale cursor-pointer disabled:opacity-50"
                              >
                                Take
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyKey !== null}
                                onClick={() =>
                                  void handleDoseAction(slot, "PENDING", true)
                                }
                                className="px-3.5 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold press-scale cursor-pointer disabled:opacity-50"
                              >
                                Snooze 15m
                              </button>
                              <button
                                type="button"
                                disabled={actionBusyKey !== null}
                                onClick={() =>
                                  void handleDoseAction(slot, "SKIPPED")
                                }
                                className="px-3.5 py-2 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/20 text-xs font-semibold press-scale cursor-pointer disabled:opacity-50"
                              >
                                Skip
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {prnMedications.length > 0 && (
                  <div className="mt-4 pt-4 border-t border-outline-variant/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-on-surface-variant flex items-center gap-1.5">
                        <span className="material-symbols-outlined text-base text-secondary">
                          healing
                        </span>
                        <span>As Needed (PRN) Medications</span>
                      </span>
                      <span className="text-[11px] text-on-surface-variant">
                        Log only when taken
                      </span>
                    </div>

                    {prnMedications.map((med) => (
                      <div
                        key={med.id}
                        className="bg-surface-container-lowest rounded-2xl p-4 shadow-xs border border-surface-variant/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-on-surface text-base">
                              {med.name}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/20 text-primary text-[10px] font-bold">
                              PRN
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant mt-0.5">
                            {med.dosage} •{" "}
                            {med.instructions || "Take as needed"} •{" "}
                            {med.stockCount} units left
                          </p>
                        </div>

                        <ActionButton
                          type="button"
                          isLoading={actionBusyKey === `prn-${med.id}`}
                          loadingLabel="Logging..."
                          disabled={actionBusyKey !== null}
                          onClick={() => void handleLogPrn(med)}
                          className="px-4 py-2 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold flex items-center gap-1.5 cursor-pointer self-start sm:self-center"
                        >
                          <span className="material-symbols-outlined text-sm text-secondary">
                            add_task
                          </span>
                          <span>Log PRN Dose</span>
                        </ActionButton>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <aside className="lg:col-span-4 flex flex-col gap-6">
            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-secondary/10 flex items-center justify-center text-secondary">
                    <span className="material-symbols-outlined text-xl">
                      water_full
                    </span>
                  </div>
                  <h4 className="font-bold text-base text-on-surface">
                    Hydration Tracker
                  </h4>
                </div>
                <span className="text-sm text-secondary font-bold">
                  {glasses.filter(Boolean).length * 250} / 2,000 ml
                </span>
              </div>
              <p className="text-xs text-on-surface-variant mb-4">
                Vital for optimal absorption of your morning and evening
                prescriptions.
              </p>

              <div className="grid grid-cols-8 gap-1.5 mb-3">
                {glasses.map((filled, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => toggleGlass(idx)}
                    title={`Glass ${idx + 1}: 250ml (${filled ? "Logged" : "Click to log"
                      })`}
                    className={`h-11 rounded-full flex items-center justify-center press-scale cursor-pointer ${filled
                      ? "bg-secondary-fixed text-primary hover:scale-105 shadow-sm"
                      : "bg-surface-container text-on-surface-variant hover:bg-surface-container-high"
                      }`}
                  >
                    <span className="material-symbols-outlined text-base">
                      {filled ? "water_drop" : "add"}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between text-xs text-on-surface-variant">
                <span>
                  {glasses.filter(Boolean).length} of 8 glasses logged
                </span>
                <button
                  type="button"
                  onClick={addGlass}
                  className="text-secondary hover:underline font-bold cursor-pointer"
                >
                  + Log 250ml
                </button>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                    <span className="material-symbols-outlined text-xl">
                      edit_note
                    </span>
                  </div>
                  <h4 className="font-bold text-base text-on-surface">
                    Daily Wellbeing
                  </h4>
                </div>
                <span className="text-xs text-on-surface-variant">
                  Self-report
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5 mb-3">
                {["Energetic", "Normal", "Mild Nausea", "Fatigue"].map(
                  (mood) => {
                    const isActive = selectedMood === mood;
                    return (
                      <button
                        key={mood}
                        type="button"
                        onClick={() => setSelectedMood(mood)}
                        className={`py-1.5 px-1 rounded-full text-xs font-semibold press-scale text-center cursor-pointer ${isActive
                          ? "bg-primary text-on-primary shadow-sm"
                          : "bg-surface-container hover:bg-surface-container-high text-on-surface-variant"
                          }`}
                      >
                        {mood}
                      </button>
                    );
                  }
                )}
              </div>

              <div className="relative">
                <textarea
                  value={clinicalNote}
                  onChange={(e) => setClinicalNote(e.target.value)}
                  className="w-full p-3 bg-surface-container-low rounded-2xl text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-secondary text-xs resize-none transition-all border border-surface-variant/40"
                  placeholder="Note subtle sensations, vitals, or side effects..."
                  rows={3}
                />
                <ActionButton
                  type="button"
                  isLoading={isSavingNote}
                  loadingLabel="Saving note..."
                  onClick={handleSaveNote}
                  className="mt-2 w-full py-2.5 rounded-full bg-surface-container-high hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base">
                    {noteSaved ? "check" : "save"}
                  </span>
                  <span>
                    {noteSaved
                      ? "Saved to Clinical Log!"
                      : "Save Clinical Note"}
                  </span>
                </ActionButton>
              </div>
            </div>

            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-full bg-secondary/10 flex items-center justify-center text-secondary">
                    <span className="material-symbols-outlined text-xl">
                      family_restroom
                    </span>
                  </div>
                  <h4 className="font-bold text-base text-on-surface">
                    Regimen Telemetry
                  </h4>
                </div>
                <span className="w-2.5 h-2.5 rounded-full bg-secondary-fixed animate-pulse" />
              </div>

              <div className="bg-surface-container-low rounded-2xl p-3 mb-3 border border-surface-variant/30">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-on-surface">
                      {medications.length} Active Prescription
                      {medications.length === 1 ? "" : "s"}
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      {weeklyStats.totalTaken} of {weeklyStats.totalScheduled}{" "}
                      doses taken this week
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary text-[10px] font-bold">
                    {weeklyStats.percent}%
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant mt-2 border-t border-surface-variant/30 pt-1.5">
                  All Take, Snooze, and Skip actions persist directly to
                  DoseLog.
                </p>
              </div>

              <div className="bg-surface-container-low rounded-2xl p-3 border border-surface-variant/30">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-on-surface">
                      Inventory Status
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      {lowStockCount > 0
                        ? `${lowStockCount} medication${lowStockCount === 1 ? "" : "s"
                        } at or below alert threshold`
                        : "All medication supplies healthy"}
                    </p>
                  </div>
                  <Link
                    href="/medications"
                    className="px-2.5 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-[10px] font-semibold hover:text-primary"
                  >
                    Cabinet
                  </Link>
                </div>
              </div>
            </div>
          </aside>
        </div>

        <ToastBanner
          message={toastMsg}
          subtitle="DoseLog synchronized with SQLite"
          onDismiss={() => setToastMsg(null)}
        />
      </div>
    </AppShell>
  );
}