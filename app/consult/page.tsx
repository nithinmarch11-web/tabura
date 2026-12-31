"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ToastBanner } from "@/components/MotionUI";

interface ExpressSlot {
  slotLabel: string;
  shortLabel: string;
  scheduledAtIso: string;
  durationMin: 5 | 10;
  waitSec: number;
}

interface DoctorItem {
  id: string;
  name: string;
  specialty: string;
  clinicianCode: string;
  status: string;
  nextAvailableMin: number;
  slots: ExpressSlot[];
}

interface ConsultationItem {
  id: string;
  sessionCode: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  slotLabel: string;
  scheduledAt: string;
  durationMin: number;
  status: string;
  reason: string | null;
  attachSnapshot: boolean;
  jitsiRoom: string;
  assessmentNotes: string | null;
  followUpNotes: string | null;
}

interface SnapshotWarning {
  type: "SPACING" | "CONFLICT" | "SUPPLY";
  title: string;
  detail: string;
  medicationName: string;
}

interface SnapshotMed {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  instructions: string | null;
  primaryTime: string;
}

interface MedicationSnapshot {
  activeMeds: SnapshotMed[];
  warnings: SnapshotWarning[];
  adherencePct: number;
  dosesTaken: number;
  dosesTotal: number;
}

function getDoctorInitials(name: string): string {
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

function formatConsultDate(iso: string, slotLabel: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return slotLabel;
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) {
    return `Today, ${slotLabel.split("–")[0].trim()}`;
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

export default function ConsultPage() {
  const [doctors, setDoctors] = useState<DoctorItem[]>([]);
  const [consultations, setConsultations] = useState<ConsultationItem[]>([]);
  const [snapshot, setSnapshot] = useState<MedicationSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const [selectedDoctorId, setSelectedDoctorId] = useState<string>("");
  const [selectedSlot, setSelectedSlot] = useState<ExpressSlot | null>(null);
  const [unlockSec, setUnlockSec] = useState<number>(300);
  const [attachSnapshot, setAttachSnapshot] = useState(true);
  const [reason, setReason] = useState("");
  const [booking, setBooking] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [lastBookedCode, setLastBookedCode] = useState<string | null>(null);
  const [demoJoinOverride, setDemoJoinOverride] = useState(false);

  const [notesModalConsult, setNotesModalConsult] =
    useState<ConsultationItem | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [docsRes, consultsRes] = await Promise.all([
        fetch("/api/consultations/doctors"),
        fetch("/api/consultations"),
      ]);

      let loadedDoctors: DoctorItem[] = [];
      if (docsRes.ok) {
        const docsData = await docsRes.json();
        loadedDoctors = docsData.doctors ?? [];
        setDoctors(loadedDoctors);
      }

      if (consultsRes.ok) {
        const data = await consultsRes.json();
        if (loadedDoctors.length === 0 && Array.isArray(data.doctors)) {
          loadedDoctors = data.doctors;
          setDoctors(loadedDoctors);
        }
        setConsultations(data.consultations ?? []);
        setSnapshot(data.snapshot ?? null);
      }

      if (loadedDoctors.length > 0) {
        setSelectedDoctorId((prev) => prev || loadedDoctors[0].id);
        setSelectedSlot((prev) => {
          if (prev) return prev;
          const firstSlot = loadedDoctors[0].slots[0] ?? null;
          if (firstSlot) setUnlockSec(firstSlot.waitSec);
          return firstSlot;
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const pollTimer = window.setInterval(() => {
      void fetchData();
    }, 5000);
    return () => window.clearInterval(pollTimer);
  }, [fetchData]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setUnlockSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const selectedDoctor = useMemo(
    () => doctors.find((d) => d.id === selectedDoctorId) ?? doctors[0] ?? null,
    [doctors, selectedDoctorId]
  );

  const filteredDoctors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return doctors;
    return doctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q)
    );
  }, [doctors, searchTerm]);

  const onlineCount = doctors.filter((d) => d.status === "ONLINE").length;
  const busyCount = doctors.filter((d) => d.status === "BUSY").length;

  const handleSelectSlot = (doc: DoctorItem, slot: ExpressSlot) => {
    setSelectedDoctorId(doc.id);
    setSelectedSlot(slot);
    setUnlockSec(slot.waitSec);
  };

  const handleBookSlot = async () => {
    if (!selectedDoctor || !selectedSlot || booking) return;
    setBooking(true);
    try {
      const res = await fetch("/api/consultations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          doctorId: selectedDoctor.id,
          slotLabel: selectedSlot.slotLabel,
          scheduledAtIso: selectedSlot.scheduledAtIso,
          durationMin: selectedSlot.durationMin,
          reason: reason.trim() || undefined,
          attachSnapshot,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setToast(err.error || "Could not book express slot.");
        return;
      }
      const created = await res.json();
      const code = created?.consultation?.sessionCode ?? "";
      setLastBookedCode(code || null);
      setReason("");
      setToast(
        `Booked ${selectedSlot.durationMin}m express slot (${code}) with ${selectedDoctor.name}`
      );
      await fetchData();
    } finally {
      setBooking(false);
    }
  };

  return (
    <AppShell title="Consult a Doctor" subtitle="Tabura Teleconsultation">
      <div className="flex flex-col gap-6">
        {/* Clinical Disclaimer Bar */}
        <div className="rounded-2xl bg-surface-container-low border border-outline-variant/50 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="material-symbols-outlined text-secondary text-[20px]">
              verified_user
            </span>
            <p className="text-xs sm:text-sm text-on-surface-variant">
              <strong className="font-semibold text-on-surface">
                Tele-triage &amp; decision support:
              </strong>{" "}
              Clinicians review your active medication snapshot to resolve spacing
              or interaction concerns. Not for acute medical emergencies.
            </p>
          </div>
          <span className="text-[11px] font-mono font-semibold text-secondary bg-secondary-container/40 border border-secondary/20 px-3 py-1 rounded-full">
            HIPAA-Ready Session
          </span>
        </div>

        {/* Booking Confirmation Banner with Session ID */}
        {lastBookedCode && (
          <div className="rounded-2xl bg-emerald-50 border border-emerald-400 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="material-symbols-outlined text-emerald-700 text-[20px]">
                event_available
              </span>
              <p className="text-xs sm:text-sm text-emerald-950 font-medium">
                Express consultation confirmed! Session ID:{" "}
                <strong className="font-mono font-bold">{lastBookedCode}</strong>
                . Your clinician can now see it in their live queue.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setLastBookedCode(null)}
              className="text-xs font-semibold text-emerald-900 hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Page Heading + Search */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <h2 className="text-2xl sm:text-3xl font-bold text-primary tracking-tight">
              Express Clinical Tele-Triage
            </h2>
            <p className="text-sm text-on-surface-variant mt-1 max-w-2xl">
              Book a quick 5–10 minute express video session when unsure about a
              medication or timing conflict.
            </p>
          </div>
          <div className="relative w-full md:w-72">
            <span className="material-symbols-outlined text-outline text-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none">
              search
            </span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search clinicians or specialties..."
              className="w-full pl-10 pr-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-variant/60 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/20"
            />
          </div>
        </div>

        {/* Primary 12-Column Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Available Clinicians + Past & Upcoming Consultations */}
          <div className="lg:col-span-8 flex flex-col gap-8">
            {/* Available Clinicians */}
            <section className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-primary">
                  Available Clinicians
                </h3>
                <span className="text-xs font-semibold text-on-surface-variant tabular-nums">
                  {onlineCount} Online • {busyCount} Busy • 5–10m Express Slots
                </span>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="h-48 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest p-5 skeleton-box"
                    />
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredDoctors.map((doc) => {
                    const isBusy = doc.status === "BUSY";
                    const isOffline = doc.status === "OFFLINE";
                    return (
                      <article
                        key={doc.id}
                        className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col justify-between gap-4 hover-lift"
                      >
                        <header className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-12 h-12 rounded-full bg-surface-container border border-outline-variant/50 flex items-center justify-center font-bold text-primary text-sm shrink-0">
                              {getDoctorInitials(doc.name)}
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-primary text-base truncate">
                                {doc.name}
                              </h4>
                              <p className="text-xs text-on-surface-variant truncate">
                                {doc.specialty}
                              </p>
                            </div>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tabular-nums shrink-0 border ${
                              isOffline
                                ? "bg-surface-container border-outline-variant text-on-surface-variant"
                                : isBusy
                                ? "bg-amber-50 border-amber-300 text-amber-800"
                                : "bg-emerald-50 border-emerald-400 text-emerald-900"
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${
                                isOffline
                                  ? "bg-outline"
                                  : isBusy
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                              }`}
                            />
                            {isOffline
                              ? "OFFLINE"
                              : `NEXT IN ${doc.nextAvailableMin} MIN`}
                          </span>
                        </header>

                        <div className="pt-3 border-t border-outline-variant/30 flex flex-col gap-2">
                          <div className="flex items-center justify-between">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                              Quick Slot Picker
                            </span>
                            <span className="text-[11px] font-medium text-outline">
                              Today
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {doc.slots.map((slot) => {
                              const isSelected =
                                selectedDoctorId === doc.id &&
                                selectedSlot?.slotLabel === slot.slotLabel;
                              return (
                                <button
                                  key={slot.slotLabel}
                                  type="button"
                                  onClick={() => handleSelectSlot(doc, slot)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-semibold tabular-nums border transition-colors press-scale cursor-pointer ${
                                    isSelected
                                      ? "bg-secondary text-on-secondary border-secondary shadow-xs"
                                      : "bg-surface-container-lowest text-primary border-outline-variant hover:bg-surface-container"
                                  }`}
                                >
                                  {slot.shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Past & Upcoming Consultations Table */}
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-primary">
                  Past &amp; Upcoming Consultations
                </h3>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-surface-container-low border border-outline-variant/50 text-[11px] font-semibold text-on-surface-variant cursor-pointer">
                  <input
                    type="checkbox"
                    checked={demoJoinOverride}
                    onChange={(e) => setDemoJoinOverride(e.target.checked)}
                    className="w-3.5 h-3.5 rounded text-secondary border-outline-variant focus:ring-secondary"
                  />
                  <span>Demo Override: Join Now</span>
                </label>
              </div>
              <div className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-surface-container-low border-b border-outline-variant/40">
                      <tr>
                        <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                          Doctor
                        </th>
                        <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                          Date / Slot
                        </th>
                        <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                          Duration
                        </th>
                        <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
                          Status
                        </th>
                        <th className="px-5 py-3 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/30">
                      {consultations.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-5 py-8 text-center text-sm text-on-surface-variant"
                          >
                            No consultations booked yet. Select a 5–10m express
                            slot above to get started.
                          </td>
                        </tr>
                      ) : (
                        consultations.map((c) => {
                          const msUntil =
                            new Date(c.scheduledAt).getTime() - Date.now();
                          const minsUntil = Math.max(
                            0,
                            Math.ceil(msUntil / 60000)
                          );
                          const isActiveSession =
                            c.status === "UPCOMING" ||
                            c.status === "IN_PROGRESS";
                          const canJoin =
                            c.status === "IN_PROGRESS" ||
                            demoJoinOverride ||
                            (c.status === "UPCOMING" &&
                              msUntil <= 2 * 60 * 1000);

                          return (
                            <tr
                              key={c.id}
                              className="hover:bg-surface-container-low/60 transition-colors"
                            >
                              <td className="px-5 py-4">
                                <p className="text-sm font-semibold text-primary">
                                  {c.doctorName}
                                </p>
                                <p className="text-[11px] font-mono text-outline">
                                  {c.sessionCode}
                                </p>
                              </td>
                              <td className="px-5 py-4 text-sm text-on-surface tabular-nums">
                                {formatConsultDate(c.scheduledAt, c.slotLabel)}
                              </td>
                              <td className="px-5 py-4 text-sm text-on-surface-variant tabular-nums">
                                {c.durationMin}m Express
                              </td>
                              <td className="px-5 py-4">
                                <span
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                                    isActiveSession
                                      ? "bg-emerald-50 border-emerald-400 text-emerald-900"
                                      : "bg-surface-container border-outline-variant text-primary"
                                  }`}
                                >
                                  {c.status === "IN_PROGRESS"
                                    ? "LIVE NOW"
                                    : c.status}
                                </span>
                              </td>
                              <td className="px-5 py-4 text-right">
                                {c.status === "COMPLETED" ? (
                                  <button
                                    type="button"
                                    onClick={() => setNotesModalConsult(c)}
                                    className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-surface-container-lowest text-primary border border-outline-variant text-xs font-semibold hover:bg-surface-container press-scale cursor-pointer"
                                  >
                                    View Notes
                                  </button>
                                ) : isActiveSession && canJoin ? (
                                  <Link
                                    href={`/consult/session/${c.id}`}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-semibold hover:bg-primary press-scale"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">
                                      videocam
                                    </span>
                                    Join Video Call
                                  </Link>
                                ) : isActiveSession ? (
                                  <button
                                    type="button"
                                    disabled
                                    title="Unlocks 2 minutes before slot (or enable Demo Override)"
                                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container text-on-surface-variant border border-outline-variant/60 text-xs font-semibold tabular-nums cursor-not-allowed"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">
                                      lock_clock
                                    </span>
                                    Join in {minsUntil}m
                                  </button>
                                ) : (
                                  <span className="text-xs text-outline">—</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          </div>

          {/* Right 4 Columns: Confirm Express Slot + Medication Snapshot Attached */}
          <div className="lg:col-span-4 flex flex-col gap-6">
            {/* Confirm Express Slot Card */}
            <section className="bg-surface-container-lowest border-2 border-secondary/60 rounded-2xl p-5 flex flex-col gap-4 shadow-sm">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-outline-variant/40">
                <div>
                  <h3 className="font-bold text-primary text-base">
                    Confirm {selectedSlot?.durationMin ?? 10}-Min Express Slot
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {selectedDoctor
                      ? `${selectedDoctor.name} • ${selectedDoctor.specialty
                          .split("•")[0]
                          .trim()}`
                      : "Select a clinician"}
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-400 text-emerald-900 text-[10px] font-bold uppercase shrink-0">
                  EXPRESS
                </span>
              </div>

              <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl p-3.5 flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Time Window
                  </span>
                  <span className="text-xs font-bold text-primary tabular-nums">
                    {selectedSlot?.slotLabel ?? "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-on-surface-variant">
                    Room Unlocks In
                  </span>
                  <span className="font-mono text-xs font-bold text-secondary tabular-nums">
                    {formatCountdown(unlockSec)}
                  </span>
                </div>
              </div>

              <p className="text-xs text-on-surface-variant flex items-start gap-2">
                <span className="material-symbols-outlined text-secondary text-[16px] shrink-0 mt-0.5">
                  info
                </span>
                <span>
                  Video room unlocks 2 minutes before your slot — no long
                  waiting room.
                </span>
              </p>

              <div>
                <label
                  htmlFor="consult-reason"
                  className="block text-xs font-semibold text-primary mb-1"
                >
                  Quick Question (optional)
                </label>
                <input
                  id="consult-reason"
                  type="text"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g., Spacing Thyronorm with calcium..."
                  className="w-full px-3 py-2 rounded-xl bg-surface border border-outline-variant/60 text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary"
                />
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 cursor-pointer">
                <div className="flex flex-col">
                  <span className="text-xs font-semibold text-primary">
                    Auto-attach Medication Snapshot
                  </span>
                  <span className="text-[11px] text-on-surface-variant">
                    {snapshot?.activeMeds.length ?? 0} active meds + Smart
                    Conflict &amp; Spacing Guard warnings
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={attachSnapshot}
                  onChange={(e) => setAttachSnapshot(e.target.checked)}
                  className="w-4 h-4 rounded text-secondary border-outline-variant focus:ring-secondary shrink-0"
                />
              </label>

              <button
                type="button"
                disabled={!selectedDoctor || !selectedSlot || booking}
                onClick={handleBookSlot}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-secondary text-on-secondary text-sm font-bold hover:bg-primary transition-colors press-scale cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[20px]">
                  event_available
                </span>
                <span>{booking ? "Booking..." : "Book Express Slot"}</span>
              </button>
            </section>

            {/* Medication Snapshot Attached */}
            <aside className="bg-surface-container-lowest border border-outline-variant/50 rounded-2xl p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-outline-variant/40">
                <div>
                  <h3 className="font-bold text-primary text-base">
                    Your Medication Snapshot Attached
                  </h3>
                  <p className="text-xs text-on-surface-variant">
                    Smart Conflict &amp; Spacing Guard
                  </p>
                </div>
                <span className="material-symbols-outlined text-secondary text-[22px] shrink-0">
                  fact_check
                </span>
              </div>

              {/* Guard Warnings */}
              <div className="flex flex-col gap-2.5">
                {snapshot && snapshot.warnings.length > 0 ? (
                  snapshot.warnings.map((w, i) => (
                    <div
                      key={`${w.title}-${i}`}
                      className={`p-3 rounded-xl border flex items-start gap-2.5 ${
                        w.type === "CONFLICT"
                          ? "bg-red-50/70 border-red-200"
                          : "bg-amber-50 border-amber-300"
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-[18px] shrink-0 mt-0.5 ${
                          w.type === "CONFLICT"
                            ? "text-error"
                            : "text-amber-700"
                        }`}
                      >
                        {w.type === "CONFLICT" ? "warning" : "schedule"}
                      </span>
                      <div>
                        <p
                          className={`text-xs font-bold ${
                            w.type === "CONFLICT"
                              ? "text-error"
                              : "text-amber-800"
                          }`}
                        >
                          {w.title}
                        </p>
                        <p className="text-xs text-on-surface mt-0.5">
                          {w.detail}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-secondary text-[18px]">
                      check_circle
                    </span>
                    <p className="text-xs text-emerald-950 font-medium">
                      No spacing or drug conflict alerts detected in your active
                      regimen.
                    </p>
                  </div>
                )}
              </div>

              {/* Active Medications */}
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                  Active Regimen ({snapshot?.activeMeds.length ?? 0} Scripts)
                </span>
                <ul className="divide-y divide-outline-variant/30 border border-outline-variant/40 rounded-xl overflow-hidden">
                  {(snapshot?.activeMeds ?? []).slice(0, 5).map((med) => (
                    <li
                      key={med.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-surface-container-lowest"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-primary truncate">
                          {med.name}
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {med.dosage} • {med.instructions || med.frequency}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-primary tabular-nums shrink-0">
                        {med.primaryTime}
                      </span>
                    </li>
                  ))}
                  {snapshot && snapshot.activeMeds.length === 0 && (
                    <li className="px-3.5 py-3 text-xs text-on-surface-variant text-center">
                      No active medications in your cabinet yet.
                    </li>
                  )}
                </ul>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Consultation Notes Modal */}
      {notesModalConsult && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-backdrop-in">
          <div className="bg-surface-container-lowest border border-outline-variant rounded-2xl max-w-lg w-full p-6 shadow-xl animate-modal-in flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant/40 pb-3">
              <div>
                <h3 className="font-bold text-lg text-primary">
                  Consultation Summary • {notesModalConsult.sessionCode}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {notesModalConsult.doctorName} •{" "}
                  {formatConsultDate(
                    notesModalConsult.scheduledAt,
                    notesModalConsult.slotLabel
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNotesModalConsult(null)}
                className="p-1.5 rounded-full hover:bg-surface-container text-on-surface-variant cursor-pointer"
              >
                <span className="material-symbols-outlined text-[20px]">
                  close
                </span>
              </button>
            </div>
            <div className="flex flex-col gap-3 text-sm">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant block mb-1">
                  Clinical Assessment &amp; Conflict Resolution
                </span>
                <p className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface">
                  {notesModalConsult.assessmentNotes ||
                    "No assessment notes recorded."}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-on-surface-variant block mb-1">
                  Follow-Up Advice
                </span>
                <p className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/40 text-on-surface">
                  {notesModalConsult.followUpNotes ||
                    "Continue current schedule as directed."}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setNotesModalConsult(null)}
              className="self-end px-5 py-2 rounded-full bg-primary text-on-primary text-xs font-bold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      )}

      <ToastBanner
        message={toast}
        subtitle="Teleconsultation schedule updated"
        onDismiss={() => setToast(null)}
      />
    </AppShell>
  );
}
