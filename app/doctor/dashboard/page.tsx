"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ToastBanner } from "@/components/MotionUI";

interface DoctorProfile {
  id: string;
  name: string;
  email: string;
  specialty: string;
  clinicianCode: string;
  status: "ONLINE" | "BUSY" | "OFFLINE";
  nextAvailableMin: number;
}

interface QueueConsultation {
  id: string;
  sessionCode: string;
  patientId: string;
  patientName: string;
  patientCode: string;
  slotLabel: string;
  scheduledAt: string;
  durationMin: number;
  status: string;
  reason: string;
  warningSummary: string;
  warningType: "NONE" | "SPACING" | "CONFLICT" | "SUPPLY";
  warningCount: number;
  jitsiRoom: string;
  assessmentNotes: string | null;
  followUpNotes: string | null;
  startedAt: string | null;
  endedAt: string | null;
}

interface DashboardKpis {
  waitingCount: number;
  waitingWithAlerts: number;
  completedCount: number;
  conflictsResolved: number;
  avgDurationLabel: string;
}

function getInitials(name: string): string {
  const cleaned = name.replace(/^Dr\.\s*/i, "").trim();
  const parts = cleaned.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatCountdown(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function formatDuration(startIso: string | null, endIso: string | null, fallbackMin: number): string {
  if (startIso && endIso) {
    const sec = Math.max(60, Math.round((new Date(endIso).getTime() - new Date(startIso).getTime()) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
  }
  return `${String(fallbackMin).padStart(2, "0")}m 00s`;
}

export default function DoctorDashboardPage() {
  const router = useRouter();
  const [doctor, setDoctor] = useState<DoctorProfile | null>(null);
  const [queue, setQueue] = useState<QueueConsultation[]>([]);
  const [history, setHistory] = useState<QueueConsultation[]>([]);
  const [kpis, setKpis] = useState<DashboardKpis | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeNav, setActiveNav] = useState<"dashboard" | "queue" | "history">("dashboard");
  const [countdownSec, setCountdownSec] = useState(402);
  const [toast, setToast] = useState<string | null>(null);
  const [notesModal, setNotesModal] = useState<QueueConsultation | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await fetch("/api/consultations");
      if (res.status === 401) {
        router.push("/doctor/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setDoctor(data.doctor);
      const q: QueueConsultation[] = data.queue ?? [];
      setQueue(q);
      setHistory(data.history ?? []);
      setKpis(data.kpis ?? null);
      if (q.length > 0) {
        const diff = Math.max(
          0,
          Math.round((new Date(q[0].scheduledAt).getTime() - Date.now()) / 1000)
        );
        setCountdownSec(diff);
      }
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    loadDashboard();
    const pollTimer = window.setInterval(() => {
      loadDashboard();
    }, 6000);
    return () => window.clearInterval(pollTimer);
  }, [loadDashboard]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdownSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleStatusChange = async (nextStatus: "ONLINE" | "BUSY" | "OFFLINE") => {
    if (!doctor) return;
    setDoctor({ ...doctor, status: nextStatus });
    const res = await fetch("/api/doctors/status", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      setToast(`Availability updated to ${nextStatus}`);
    }
  };

  const handleStartCall = async (consultId: string) => {
    await fetch(`/api/consultations/${consultId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "START" }),
    });
    router.push(`/doctor/session/${consultId}`);
  };

  const handleSkipPatient = async (consultId: string) => {
    const res = await fetch(`/api/consultations/${consultId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SKIP" }),
    });
    if (res.ok) {
      setToast("Patient moved to skipped history");
      await loadDashboard();
    }
  };

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/doctor/login");
    router.refresh();
  };

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return queue;
    return queue.filter(
      (item) =>
        item.patientName.toLowerCase().includes(q) ||
        item.sessionCode.toLowerCase().includes(q) ||
        item.reason.toLowerCase().includes(q)
    );
  }, [queue, searchQuery]);

  const filteredHistory = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return history;
    return history.filter(
      (item) =>
        item.patientName.toLowerCase().includes(q) ||
        item.sessionCode.toLowerCase().includes(q)
    );
  }, [history, searchQuery]);

  const nextPatient = filteredQueue[0] ?? null;
  const remainingQueue = filteredQueue.slice(1);
  const latestCompleted = history.find((h) => h.status === "COMPLETED") ?? null;

  const todayLabel = new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="min-h-screen bg-surface flex flex-col lg:flex-row">
      {/* Left Clinician Sidebar (No Patient Sidebar) */}
      <aside className="w-full lg:w-64 shrink-0 bg-primary text-on-primary flex flex-col justify-between p-5 lg:min-h-screen">
        <div className="flex flex-col gap-6">
          {/* Brand Wordmark */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-secondary-fixed flex items-center justify-center text-primary">
                <span className="material-symbols-outlined text-[22px]">
                  medical_services
                </span>
              </div>
              <div>
                <span className="font-bold text-lg tracking-tight text-white block">
                  Tabura
                </span>
                <span className="text-[10px] font-bold text-primary-fixed-dim uppercase tracking-widest block">
                  Clinician Portal
                </span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-full bg-primary-container text-secondary-fixed font-mono text-[11px]">
              v2.4
            </span>
          </div>

          {/* Next Consultation Quick Card */}
          <div className="rounded-2xl border border-white/10 bg-[#022019] p-3.5">
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-secondary-fixed shrink-0" />
              <span className="text-xs font-semibold text-white tabular-nums">
                {nextPatient
                  ? `Next slot • in ${formatCountdown(countdownSec)}`
                  : "Queue clear"}
              </span>
            </div>
            <p className="text-[11px] text-primary-fixed-dim truncate tabular-nums">
              {nextPatient
                ? `${nextPatient.patientName} • ${nextPatient.slotLabel.split("–")[0].trim()} (${nextPatient.durationMin}m)`
                : "No patients waiting"}
            </p>
          </div>

          {/* Clinician Navigation */}
          <nav aria-label="Clinician navigation" className="flex flex-col gap-1">
            <button
              type="button"
              onClick={() => setActiveNav("dashboard")}
              className={`flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === "dashboard"
                  ? "bg-secondary text-on-secondary"
                  : "text-primary-fixed-dim hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className="material-symbols-outlined text-[20px]">
                dashboard
              </span>
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveNav("queue")}
              className={`flex items-center justify-between px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === "queue"
                  ? "bg-secondary text-on-secondary"
                  : "text-primary-fixed-dim hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[20px]">
                  groups
                </span>
                <span>Waiting Queue</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-primary text-[11px] font-bold tabular-nums">
                {queue.length}
              </span>
            </button>
            {nextPatient && (
              <Link
                href={`/doctor/session/${nextPatient.id}`}
                className="flex items-center gap-3 px-4 py-2.5 rounded-full text-sm font-semibold text-primary-fixed-dim hover:bg-white/5 hover:text-white transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]">
                  videocam
                </span>
                <span>Live Room</span>
              </Link>
            )}
            <button
              type="button"
              onClick={() => setActiveNav("history")}
              className={`flex items-center justify-between px-4 py-2.5 rounded-full text-sm font-semibold transition-colors cursor-pointer ${
                activeNav === "history"
                  ? "bg-secondary text-on-secondary"
                  : "text-primary-fixed-dim hover:bg-white/5 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3">
                <span className="material-symbols-outlined text-[20px]">
                  history
                </span>
                <span>Session History</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-primary-container text-primary-fixed-dim text-[11px] font-bold tabular-nums">
                {history.length}
              </span>
            </button>
          </nav>
        </div>

        {/* Clinician Profile Footer */}
        <div className="pt-4 mt-6 border-t border-white/10 flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary-container border border-secondary-fixed/50 flex items-center justify-center font-bold text-xs text-white shrink-0">
              {doctor ? getInitials(doctor.name) : "DR"}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">
                {doctor?.name ?? "Clinician"}
              </p>
              <p className="font-mono text-[11px] text-primary-fixed-dim">
                Clinician ID {doctor?.clinicianCode ?? "#DR-402"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex items-center gap-2 text-xs text-primary-fixed-dim hover:text-secondary-fixed cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">logout</span>
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="bg-surface-container-lowest border-b border-outline-variant/40 px-6 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider block">
              Clinician Overview
            </span>
            <h1 className="text-xl font-bold text-primary">{todayLabel}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => loadDashboard()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface border border-outline-variant/60 text-xs font-semibold text-primary hover:bg-surface-container cursor-pointer"
              title="Refresh queue"
            >
              <span className="material-symbols-outlined text-[16px]">
                refresh
              </span>
              <span>Refresh</span>
            </button>
            <div className="relative">
              <span className="material-symbols-outlined text-outline text-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
                search
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search patients, session IDs..."
                className="w-56 sm:w-64 pl-10 pr-4 py-2 rounded-full bg-surface border border-outline-variant/60 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary"
              />
            </div>

            {/* Live ONLINE / BUSY / OFFLINE Segmented Toggle */}
            <div
              className="flex items-center gap-1 bg-surface-container border border-outline-variant/50 rounded-full p-1"
              role="group"
              aria-label="Clinician availability status"
            >
              {(["ONLINE", "BUSY", "OFFLINE"] as const).map((st) => {
                const active = doctor?.status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleStatusChange(st)}
                    className={`px-3.5 py-1 rounded-full text-[11px] font-bold uppercase transition-colors cursor-pointer ${
                      active
                        ? st === "ONLINE"
                          ? "bg-secondary text-on-secondary"
                          : st === "BUSY"
                          ? "bg-amber-600 text-white"
                          : "bg-primary text-white"
                        : "text-on-surface-variant hover:text-primary"
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Dashboard Workspace */}
        <main className="p-6 sm:p-8 flex flex-col gap-6 max-w-7xl w-full mx-auto">
          {/* Hero Clinic Banner */}
          <section className="bg-primary text-on-primary rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="flex flex-col gap-2">
              <div className="inline-flex items-center gap-2 self-start px-3 py-1 rounded-full bg-primary-container">
                <span className="w-2 h-2 rounded-full bg-secondary-fixed" />
                <span className="text-[11px] font-bold uppercase tracking-wider tabular-nums">
                  ACTIVE CLINIC • {queue.length} Express Slots Booked
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {nextPatient
                  ? "Ready for your next express slot"
                  : "All scheduled slots completed"}
              </h2>
              <p className="text-sm text-primary-fixed-dim">
                {kpis?.waitingWithAlerts ?? 0} regimen alerts queued across 5–10
                min booked sessions.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setActiveNav("history")}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-container text-white border border-white/15 text-xs font-bold hover:bg-white/10 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  history
                </span>
                <span>Session History</span>
              </button>
              {nextPatient && (
                <button
                  type="button"
                  onClick={() => handleStartCall(nextPatient.id)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-secondary-fixed text-primary text-xs font-bold hover:bg-white transition-colors cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    videocam
                  </span>
                  <span>Start Next Call</span>
                </button>
              )}
            </div>
          </section>

          {loading ? (
            <div className="h-64 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest skeleton-box" />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 8 Columns */}
              <div className="lg:col-span-8 flex flex-col gap-6">
                {/* Next Patient in Queue Card */}
                {activeNav !== "history" && nextPatient && (
                  <article className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-6 flex flex-col gap-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant/40 text-xs font-semibold text-on-surface-variant">
                          Next Patient in Queue
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-900 text-xs font-semibold tabular-nums">
                          <span className="material-symbols-outlined text-[16px]">
                            timer
                          </span>
                          <span>Starts in {formatCountdown(countdownSec)}</span>
                        </span>
                      </div>
                      <span className="text-xs font-bold text-primary tabular-nums">
                        {nextPatient.slotLabel} ({nextPatient.durationMin}m)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-surface-container border border-outline-variant/50 flex items-center justify-center font-bold text-lg text-primary shrink-0">
                          {getInitials(nextPatient.patientName)}
                        </div>
                        <div>
                          <div className="flex items-baseline gap-2.5">
                            <h3 className="text-lg font-bold text-primary">
                              {nextPatient.patientName}
                            </h3>
                            <span className="font-mono text-xs text-secondary">
                              Patient ID #{nextPatient.patientCode}
                            </span>
                          </div>
                          <p className="text-sm text-on-surface-variant mt-0.5">
                            {nextPatient.reason}
                          </p>
                        </div>
                      </div>

                      {nextPatient.warningCount > 0 && (
                        <span
                          className={`inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold uppercase border shrink-0 ${
                            nextPatient.warningType === "CONFLICT"
                              ? "bg-red-50 border-red-200 text-error"
                              : "bg-amber-50 border-amber-300 text-amber-800"
                          }`}
                        >
                          {nextPatient.warningSummary}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-outline-variant/40">
                      <button
                        type="button"
                        onClick={() => handleStartCall(nextPatient.id)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-secondary text-on-secondary text-sm font-bold hover:bg-primary transition-colors cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[20px]">
                          videocam
                        </span>
                        <span>Start Video Call</span>
                      </button>
                      <Link
                        href={`/doctor/session/${nextPatient.id}`}
                        className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-surface-container-lowest text-primary border border-outline-variant text-sm font-semibold hover:bg-surface-container"
                      >
                        <span className="material-symbols-outlined text-[18px]">
                          fact_check
                        </span>
                        <span>Review Snapshot</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleSkipPatient(nextPatient.id)}
                        className="inline-flex items-center justify-center px-4 py-2.5 rounded-full bg-surface-container-lowest text-on-surface-variant border border-outline-variant/60 text-sm font-semibold hover:bg-surface-container cursor-pointer"
                      >
                        Skip
                      </button>
                    </div>
                  </article>
                )}

                {/* 3 KPI Cards */}
                <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <article className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <header className="flex items-center justify-between">
                      <h3 className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                        Waiting Queue
                      </h3>
                      <span className="material-symbols-outlined text-amber-600 text-[20px]">
                        hourglass_top
                      </span>
                    </header>
                    <div>
                      <p className="text-3xl font-bold text-primary tabular-nums">
                        {kpis?.waitingCount ?? 0}
                      </p>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        {kpis?.waitingWithAlerts ?? 0} with regimen alerts
                      </p>
                    </div>
                  </article>

                  <article className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <header className="flex items-center justify-between">
                      <h3 className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                        Completed Today
                      </h3>
                      <span className="material-symbols-outlined text-secondary text-[20px]">
                        task_alt
                      </span>
                    </header>
                    <div>
                      <p className="text-3xl font-bold text-primary tabular-nums">
                        {kpis?.completedCount ?? 0}
                      </p>
                      <p className="text-xs text-on-surface-variant mt-0.5 tabular-nums">
                        {kpis?.avgDurationLabel ?? "5–10m express protocol"}
                      </p>
                    </div>
                  </article>

                  <article className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col justify-between gap-3">
                    <header className="flex items-center justify-between">
                      <h3 className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                        Conflicts Resolved
                      </h3>
                      <span className="material-symbols-outlined text-primary text-[20px]">
                        verified_user
                      </span>
                    </header>
                    <div>
                      <p className="text-3xl font-bold text-primary tabular-nums">
                        {kpis?.conflictsResolved ?? 0}
                      </p>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        100% documented
                      </p>
                    </div>
                  </article>
                </section>

                {/* Up Next in Queue Table */}
                {activeNav !== "history" && (
                  <section className="flex flex-col gap-3">
                    <h2 className="text-lg font-bold text-primary">
                      Up Next in Queue
                    </h2>
                    <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl overflow-hidden">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-surface-container-low border-b border-outline-variant/40">
                          <tr>
                            <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                              Patient
                            </th>
                            <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                              Alert
                            </th>
                            <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                              Express Slot
                            </th>
                            <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider text-right">
                              Action
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline-variant/30">
                          {remainingQueue.length === 0 ? (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-5 py-6 text-center text-xs text-on-surface-variant"
                              >
                                No additional patients waiting behind the active
                                slot.
                              </td>
                            </tr>
                          ) : (
                            remainingQueue.map((item) => (
                              <tr
                                key={item.id}
                                className="hover:bg-surface-container-low/60 transition-colors"
                              >
                                <td className="px-5 py-4">
                                  <p className="text-sm font-semibold text-primary">
                                    {item.patientName}
                                  </p>
                                  <p className="text-xs text-on-surface-variant">
                                    {item.reason}
                                  </p>
                                </td>
                                <td className="px-5 py-4">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                      item.warningType === "CONFLICT"
                                        ? "bg-red-50 border-red-200 text-error"
                                        : item.warningType === "SPACING" ||
                                          item.warningType === "SUPPLY"
                                        ? "bg-amber-50 border-amber-300 text-amber-800"
                                        : "bg-surface-container border-outline-variant text-primary"
                                    }`}
                                  >
                                    {item.warningSummary}
                                  </span>
                                </td>
                                <td className="px-5 py-4 text-xs font-semibold text-primary tabular-nums">
                                  {item.slotLabel.split("–")[0].trim()} (
                                  {item.durationMin}m)
                                </td>
                                <td className="px-5 py-4 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleStartCall(item.id)}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-semibold hover:bg-primary cursor-pointer"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">
                                      videocam
                                    </span>
                                    Start Call
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* Session History Table */}
                <section className="flex flex-col gap-3">
                  <h2 className="text-lg font-bold text-primary">
                    Session History
                  </h2>
                  <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl overflow-hidden">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-surface-container-low border-b border-outline-variant/40">
                        <tr>
                          <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                            Patient
                          </th>
                          <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                            Session ID
                          </th>
                          <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                            Duration
                          </th>
                          <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                            Status
                          </th>
                          <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider text-right">
                            Notes
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline-variant/30">
                        {filteredHistory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="px-5 py-6 text-center text-xs text-on-surface-variant"
                            >
                              Completed and skipped consultations will appear
                              here.
                            </td>
                          </tr>
                        ) : (
                          filteredHistory.map((h) => (
                            <tr
                              key={h.id}
                              className="hover:bg-surface-container-low/60 transition-colors"
                            >
                              <td className="px-5 py-4 text-sm font-semibold text-primary">
                                {h.patientName}
                              </td>
                              <td className="px-5 py-4 font-mono text-xs text-on-surface-variant">
                                {h.sessionCode}
                              </td>
                              <td className="px-5 py-4 text-xs text-on-surface tabular-nums">
                                {formatDuration(
                                  h.startedAt,
                                  h.endedAt,
                                  h.durationMin
                                )}
                              </td>
                              <td className="px-5 py-4">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                    h.status === "COMPLETED"
                                      ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                                      : "bg-surface-container border-outline-variant text-on-surface-variant"
                                  }`}
                                >
                                  {h.status}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => setNotesModal(h)}
                                  className="inline-flex items-center px-3 py-1.5 rounded-full bg-surface-container-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-container cursor-pointer"
                                >
                                  View Notes
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              {/* Right 4 Columns */}
              <div className="lg:col-span-4 flex flex-col gap-6">
                {/* Weekly Overview */}
                <section className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="material-symbols-outlined text-secondary text-[20px]">
                        calendar_month
                      </span>
                      <h3 className="font-bold text-primary text-sm">
                        Weekly Overview
                      </h3>
                    </div>
                    <span className="text-[11px] font-bold text-outline uppercase">
                      {new Date().toLocaleDateString("en-US", {
                        month: "short",
                        year: "numeric",
                      })}
                    </span>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {["M", "T", "W", "T", "F", "S", "S"].map((d, idx) => {
                      const todayIdx = (new Date().getDay() + 6) % 7;
                      const isToday = idx === todayIdx;
                      const dateNum = new Date(
                        Date.now() + (idx - todayIdx) * 86400000
                      ).getDate();
                      return (
                        <div
                          key={`${d}-${idx}`}
                          className={`py-2 rounded-full flex flex-col items-center gap-0.5 ${
                            isToday ? "bg-primary text-white" : "text-primary"
                          }`}
                        >
                          <span
                            className={`text-[10px] font-bold ${
                              isToday ? "text-primary-fixed-dim" : "text-outline"
                            }`}
                          >
                            {d}
                          </span>
                          <span className="text-xs font-bold tabular-nums">
                            {dateNum}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs font-semibold">
                    <span className="text-primary tabular-nums">
                      {kpis?.completedCount ?? 0}/
                      {(kpis?.completedCount ?? 0) + (kpis?.waitingCount ?? 0)}{" "}
                      Consults Today
                    </span>
                    <span className="text-secondary tabular-nums">
                      {(kpis?.completedCount ?? 0) + (kpis?.waitingCount ?? 0) >
                      0
                        ? Math.round(
                            ((kpis?.completedCount ?? 0) /
                              ((kpis?.completedCount ?? 0) +
                                (kpis?.waitingCount ?? 0))) *
                              100
                          )
                        : 100}
                      % Complete
                    </span>
                  </div>
                </section>

                {/* Latest Completed Session Card */}
                <section className="bg-primary text-white rounded-2xl p-5 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <span className="px-3 py-1 rounded-full bg-primary-container text-secondary-fixed text-[10px] font-bold uppercase">
                      Latest Completed
                    </span>
                    <span className="font-mono text-[11px] text-primary-fixed-dim tabular-nums">
                      {latestCompleted?.slotLabel.split("–")[0].trim() ?? "—"}
                    </span>
                  </div>
                  <div>
                    <h3 className="font-bold text-lg">
                      {latestCompleted?.patientName ?? "No completed sessions yet"}
                    </h3>
                    <p className="text-xs text-primary-fixed-dim mt-1">
                      {latestCompleted
                        ? latestCompleted.assessmentNotes ||
                          latestCompleted.reason
                        : "Completed consultation summaries will appear here."}
                    </p>
                  </div>
                  {latestCompleted && (
                    <button
                      type="button"
                      onClick={() => setNotesModal(latestCompleted)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-primary-container text-white border border-white/15 text-xs font-bold hover:bg-secondary-fixed hover:text-primary transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[16px]">
                        description
                      </span>
                      <span>View Session Notes</span>
                    </button>
                  )}
                </section>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Session Notes Modal */}
      {notesModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-lg w-full p-6 shadow-xl flex flex-col gap-4">
            <div className="flex items-start justify-between border-b border-outline-variant/40 pb-3">
              <div>
                <h3 className="font-bold text-lg text-primary">
                  {notesModal.patientName} • {notesModal.sessionCode}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {notesModal.slotLabel}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotesModal(null)}
                className="p-1.5 rounded-full hover:bg-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <div>
                <span className="text-[11px] font-bold uppercase text-on-surface-variant block mb-1">
                  Clinical Assessment
                </span>
                <p className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                  {notesModal.assessmentNotes || "No assessment recorded."}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase text-on-surface-variant block mb-1">
                  Follow-Up Advice
                </span>
                <p className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40">
                  {notesModal.followUpNotes || "No follow-up notes recorded."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNotesModal(null)}
              className="self-end px-5 py-2 rounded-full bg-primary text-white text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <ToastBanner
        message={toast}
        subtitle="Clinician Portal"
        onDismiss={() => setToast(null)}
      />
    </div>
  );
}
