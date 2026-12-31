"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import JitsiMeetRoom from "@/components/JitsiMeetRoom";
import { ToastBanner } from "@/components/MotionUI";

interface SessionDetail {
  id: string;
  sessionCode: string;
  status: string;
  slotLabel: string;
  scheduledAt: string;
  durationMin: number;
  reason: string | null;
  attachSnapshot: boolean;
  jitsiRoom: string;
  assessmentNotes: string;
  followUpNotes: string;
  patient: {
    id: string;
    name: string;
    code: string;
    bloodType: string | null;
  };
  doctor: {
    id: string;
    name: string;
    specialty: string;
    clinicianCode: string;
  };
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

interface PatientSnapshot {
  activeMeds: SnapshotMed[];
  warnings: SnapshotWarning[];
  adherencePct: number;
  dosesTaken: number;
  dosesTotal: number;
}

function formatElapsed(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function DoctorSessionRoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const consultId = params?.id ?? "";

  const [sessionData, setSessionData] = useState<SessionDetail | null>(null);
  const [snapshot, setSnapshot] = useState<PatientSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<"snapshot" | "notes">("snapshot");
  const [assessmentNotes, setAssessmentNotes] = useState("");
  const [followUpNotes, setFollowUpNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const loadSession = useCallback(async () => {
    if (!consultId) return;
    try {
      const res = await fetch(`/api/consultations/${consultId}`);
      if (res.status === 401) {
        router.push("/doctor/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      const loaded = data.consultation as SessionDetail | undefined;
      if (loaded && loaded.status === "UPCOMING") {
        loaded.status = "IN_PROGRESS";
        void fetch(`/api/consultations/${consultId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "START" }),
        });
      }
      setSessionData(loaded ?? null);
      setSnapshot(data.snapshot ?? null);
      setAssessmentNotes(loaded?.assessmentNotes ?? "");
      setFollowUpNotes(loaded?.followUpNotes ?? "");
    } finally {
      setLoading(false);
    }
  }, [consultId, router]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleCompleteSession = async () => {
    if (!consultId || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/consultations/${consultId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "COMPLETE",
          assessmentNotes,
          followUpNotes,
        }),
      });
      if (res.ok) {
        setToast("Notes saved & session completed");
        window.setTimeout(() => {
          router.push("/doctor/dashboard");
        }, 700);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!consultId || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/consultations/${consultId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SAVE_NOTES",
          assessmentNotes,
          followUpNotes,
        }),
      });
      if (res.ok) {
        setToast("Draft notes saved");
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="w-full max-w-4xl h-96 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest skeleton-box" />
      </div>
    );
  }

  if (!sessionData) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center p-6 gap-4">
        <p className="text-base font-semibold text-primary">
          Consultation session not found.
        </p>
        <Link
          href="/doctor/dashboard"
          className="px-5 py-2.5 rounded-full bg-primary text-white text-xs font-bold"
        >
          Return to Queue
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface">
      {/* Top Session Header */}
      <header className="bg-surface-container-lowest border-b border-outline-variant/50 px-5 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <Link
            href="/doctor/dashboard"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container border border-outline-variant/60 text-xs font-semibold text-primary hover:bg-surface-container-high"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Queue</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="font-bold text-base text-primary">TABURA</span>
            <span className="px-2.5 py-0.5 rounded-full bg-primary text-white text-[10px] font-bold uppercase">
              Clinician
            </span>
          </div>
          <span className="text-outline-variant">|</span>
          <span className="font-mono text-xs text-on-surface-variant">
            Session #{sessionData.sessionCode}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-400 text-emerald-900 text-[11px] font-bold uppercase">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {sessionData.status === "COMPLETED" ? "COMPLETED" : "ACTIVE"}
          </span>
          <span className="text-sm font-bold text-primary">
            Patient: {sessionData.patient.name} (#{sessionData.patient.code})
          </span>
        </div>
      </header>

      {/* Split-Screen Workspace: Left 65% Jitsi Video Stage / Right 35% Clinical Drawer */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Column (~65% -> 8 of 12 cols): Jitsi Meet Video Stage */}
        <section className="lg:col-span-8 bg-[#022019] text-white p-4 sm:p-5 flex flex-col justify-between gap-4 min-h-[540px] lg:min-h-[calc(100vh-57px)]">
          {/* Stage Top Bar */}
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#063B2E] border border-white/10 text-xs font-semibold">
              <span className="material-symbols-outlined text-secondary-fixed text-[16px]">
                lock
              </span>
              <span>WebRTC • Encrypted P2P</span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#063B2E] border border-white/10 font-mono text-xs tabular-nums">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span>{formatElapsed(elapsedSec)}</span>
            </div>
          </div>

          {/* Embedded WebRTC Video Room */}
          <div className="flex-1 flex flex-col">
            <JitsiMeetRoom
              roomName={sessionData.jitsiRoom}
              displayName={sessionData.doctor.name}
              peerName={sessionData.patient.name}
              consultationId={sessionData.id}
              role="DOCTOR"
            />
          </div>

          {/* Bottom Control Bar */}
          <div className="bg-primary border border-[#063B2E] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-primary-fixed-dim">
              <span className="material-symbols-outlined text-secondary-fixed text-[18px]">
                videocam
              </span>
              <span>
                Room: <strong className="text-white font-mono">{sessionData.jitsiRoom}</strong>
              </span>
            </div>

            <button
              type="button"
              onClick={handleCompleteSession}
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-error text-on-error text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
            >
              <span className="material-symbols-outlined text-[18px]">
                call_end
              </span>
              <span>{saving ? "Ending..." : "End Consultation"}</span>
            </button>
          </div>
        </section>

        {/* Right Column (~35% -> 4 of 12 cols): Patient Snapshot & Consultation Notes Drawer */}
        <aside className="lg:col-span-4 bg-surface-container-lowest border-l border-outline-variant/50 flex flex-col justify-between">
          <div>
            {/* Drawer Tabs */}
            <div
              className="grid grid-cols-2 border-b border-outline-variant/50"
              role="tablist"
              aria-label="Clinical drawer tabs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "snapshot"}
                onClick={() => setActiveTab("snapshot")}
                className={`py-4 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === "snapshot"
                    ? "text-primary border-secondary bg-surface-container-lowest"
                    : "text-on-surface-variant border-transparent bg-surface-container-low hover:text-primary"
                }`}
              >
                Patient Snapshot
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "notes"}
                onClick={() => setActiveTab("notes")}
                className={`py-4 px-3 text-xs sm:text-sm font-bold border-b-2 transition-colors cursor-pointer ${
                  activeTab === "notes"
                    ? "text-primary border-secondary bg-surface-container-lowest"
                    : "text-on-surface-variant border-transparent bg-surface-container-low hover:text-primary"
                }`}
              >
                Consultation Notes
              </button>
            </div>

            {/* Tab Panel 1: Patient Snapshot */}
            {activeTab === "snapshot" && (
              <div className="p-5 flex flex-col gap-5">
                {sessionData.reason && (
                  <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                      Patient Question
                    </span>
                    <p className="text-xs font-medium text-primary mt-1">
                      {sessionData.reason}
                    </p>
                  </div>
                )}

                {/* Adherence Summary */}
                <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl p-4 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold text-on-surface-variant uppercase">
                      7-Day Adherence
                    </p>
                    <p className="text-2xl font-bold text-primary tabular-nums">
                      {snapshot?.adherencePct ?? 100}%
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs font-bold text-secondary tabular-nums">
                      {snapshot?.dosesTaken ?? 0} / {snapshot?.dosesTotal ?? 0}{" "}
                      Doses
                    </p>
                    <p className="text-xs text-on-surface-variant">
                      {snapshot?.activeMeds.length ?? 0} Active Scripts
                    </p>
                  </div>
                </div>

                {/* Smart Conflict & Spacing Guard */}
                <div className="flex flex-col gap-2.5">
                  <h2 className="text-sm font-bold text-primary">
                    Smart Conflict &amp; Spacing Guard
                  </h2>
                  {snapshot && snapshot.warnings.length > 0 ? (
                    snapshot.warnings.map((w, idx) => (
                      <div
                        key={`${w.title}-${idx}`}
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
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 font-medium">
                      No spacing or conflict warnings attached.
                    </div>
                  )}
                </div>

                {/* Active Medications */}
                <div className="flex flex-col gap-2">
                  <h2 className="text-sm font-bold text-primary">
                    Active Medications
                  </h2>
                  <ul className="divide-y divide-outline-variant/30 border border-outline-variant/40 rounded-xl overflow-hidden">
                    {(snapshot?.activeMeds ?? []).map((med) => (
                      <li
                        key={med.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-2"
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
                    {(!snapshot || snapshot.activeMeds.length === 0) && (
                      <li className="px-4 py-3 text-xs text-on-surface-variant text-center">
                        No active medications in snapshot.
                      </li>
                    )}
                  </ul>
                </div>
              </div>
            )}

            {/* Tab Panel 2: Consultation Notes */}
            {activeTab === "notes" && (
              <div className="p-5 flex flex-col gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="consult-assessment"
                    className="text-xs font-bold text-primary"
                  >
                    Clinical Assessment &amp; Conflict Resolution
                  </label>
                  <textarea
                    id="consult-assessment"
                    rows={6}
                    value={assessmentNotes}
                    onChange={(e) => setAssessmentNotes(e.target.value)}
                    placeholder="Document regimen review, spacing adjustments, and patient guidance..."
                    className="w-full p-3 rounded-xl bg-surface border border-outline-variant/60 text-xs sm:text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="consult-followup"
                    className="text-xs font-bold text-primary"
                  >
                    Follow-Up Advice
                  </label>
                  <textarea
                    id="consult-followup"
                    rows={4}
                    value={followUpNotes}
                    onChange={(e) => setFollowUpNotes(e.target.value)}
                    placeholder="Next check-in or red-flag instructions..."
                    className="w-full p-3 rounded-xl bg-surface border border-outline-variant/60 text-xs sm:text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={saving}
                  className="self-start px-4 py-2 rounded-full bg-surface-container border border-outline-variant text-xs font-semibold text-primary hover:bg-surface-container-high cursor-pointer"
                >
                  Save Draft Notes
                </button>
              </div>
            )}
          </div>

          {/* Drawer Footer Action */}
          <div className="p-5 border-t border-outline-variant/40 bg-surface-container-lowest">
            <button
              type="button"
              onClick={handleCompleteSession}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-secondary text-on-secondary text-sm font-bold hover:bg-primary transition-colors cursor-pointer disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-[20px]">
                check_circle
              </span>
              <span>
                {saving ? "Saving..." : "Save Notes & Complete Session"}
              </span>
            </button>
          </div>
        </aside>
      </div>

      <ToastBanner
        message={toast}
        subtitle="Session synced"
        onDismiss={() => setToast(null)}
      />
    </div>
  );
}
