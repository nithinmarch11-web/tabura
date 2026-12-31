"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import JitsiMeetRoom from "@/components/JitsiMeetRoom";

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
  patient: {
    id: string;
    name: string;
    code: string;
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

export default function PatientConsultSessionPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const consultId = params?.id ?? "";

  const [sessionData, setSessionData] = useState<SessionDetail | null>(null);
  const [snapshot, setSnapshot] = useState<PatientSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);

  const loadSession = useCallback(async () => {
    if (!consultId) return;
    try {
      const res = await fetch(`/api/consultations/${consultId}`);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) return;
      const data = await res.json();
      setSessionData(data.consultation);
      setSnapshot(data.snapshot ?? null);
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

  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-6">
        <div className="w-full max-w-5xl h-96 rounded-2xl border border-outline-variant/40 bg-surface-container-lowest skeleton-box" />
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
          href="/consult"
          className="px-5 py-2.5 rounded-full bg-primary text-white text-xs font-bold"
        >
          Back to Consult a Doctor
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
            href="/consult"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-container border border-outline-variant/60 text-xs font-semibold text-primary hover:bg-surface-container-high"
          >
            <span className="material-symbols-outlined text-[16px]">
              arrow_back
            </span>
            <span>Consultations</span>
          </Link>
          <span className="font-bold text-base text-primary">TABURA</span>
          <span className="text-outline-variant">|</span>
          <span className="font-mono text-xs text-on-surface-variant">
            Session #{sessionData.sessionCode}
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-400 text-emerald-900 text-[11px] font-bold uppercase">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {sessionData.status === "IN_PROGRESS" ? "LIVE" : sessionData.status}
          </span>
          <span className="text-sm font-bold text-primary">
            {sessionData.doctor.name}
          </span>
        </div>
      </header>

      {/* Split Workspace */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Embedded Jitsi Meet Room */}
        <section className="lg:col-span-8 bg-[#022019] text-white p-4 sm:p-5 flex flex-col justify-between gap-4 min-h-[540px] lg:min-h-[calc(100vh-57px)]">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#063B2E] border border-white/10 text-xs font-semibold">
              <span className="material-symbols-outlined text-secondary-fixed text-[16px]">
                lock
              </span>
              <span>Encrypted Teleconsultation • {sessionData.slotLabel}</span>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#063B2E] border border-white/10 font-mono text-xs tabular-nums">
              <span className="w-2 h-2 rounded-full bg-secondary-fixed" />
              <span>{formatElapsed(elapsedSec)}</span>
            </div>
          </div>

          <div className="flex-1 flex flex-col">
            <JitsiMeetRoom
              roomName={sessionData.jitsiRoom}
              displayName={sessionData.patient.name}
              peerName={sessionData.doctor.name}
              consultationId={sessionData.id}
              role="PATIENT"
              onLeft={() => router.push("/consult")}
            />
          </div>

          <div className="bg-primary border border-[#063B2E] rounded-2xl px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs text-primary-fixed-dim">
              Clinician:{" "}
              <strong className="text-white">{sessionData.doctor.name}</strong>{" "}
              ({sessionData.doctor.specialty.split("•")[0].trim()})
            </span>
            <Link
              href="/consult"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-error text-on-error text-xs font-bold hover:opacity-90 transition-opacity"
            >
              <span className="material-symbols-outlined text-[18px]">
                call_end
              </span>
              <span>Leave Call</span>
            </Link>
          </div>
        </section>

        {/* Right: Attached Medication Snapshot Summary */}
        <aside className="lg:col-span-4 bg-surface-container-lowest border-l border-outline-variant/50 p-5 flex flex-col gap-5">
          <div className="pb-3 border-b border-outline-variant/40">
            <h2 className="font-bold text-primary text-base">
              Shared Medication Snapshot
            </h2>
            <p className="text-xs text-on-surface-variant">
              Visible to {sessionData.doctor.name} during this session
            </p>
          </div>

          {sessionData.reason && (
            <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/40">
              <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                Your Question
              </span>
              <p className="text-xs font-medium text-primary mt-1">
                {sessionData.reason}
              </p>
            </div>
          )}

          {snapshot ? (
            <>
              <div className="bg-surface-container-low border border-outline-variant/40 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-bold text-on-surface-variant uppercase">
                    7-Day Adherence
                  </p>
                  <p className="text-2xl font-bold text-primary tabular-nums">
                    {snapshot.adherencePct}%
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-bold text-secondary tabular-nums">
                    {snapshot.dosesTaken} / {snapshot.dosesTotal} Doses
                  </p>
                  <p className="text-xs text-on-surface-variant">
                    {snapshot.activeMeds.length} Active Scripts
                  </p>
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Smart Conflict &amp; Spacing Guard
                </h3>
                {snapshot.warnings.length > 0 ? (
                  snapshot.warnings.map((w, idx) => (
                    <div
                      key={`${w.title}-${idx}`}
                      className={`p-3 rounded-xl border flex items-start gap-2 ${
                        w.type === "CONFLICT"
                          ? "bg-red-50/70 border-red-200"
                          : "bg-amber-50 border-amber-300"
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-[18px] shrink-0 ${
                          w.type === "CONFLICT"
                            ? "text-error"
                            : "text-amber-700"
                        }`}
                      >
                        {w.type === "CONFLICT" ? "warning" : "schedule"}
                      </span>
                      <div>
                        <p className="text-xs font-bold text-primary">
                          {w.title}
                        </p>
                        <p className="text-xs text-on-surface mt-0.5">
                          {w.detail}
                        </p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-on-surface-variant">
                    No active conflict or spacing alerts.
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-on-surface-variant">
                  Active Medications
                </h3>
                <ul className="divide-y divide-outline-variant/30 border border-outline-variant/40 rounded-xl overflow-hidden">
                  {snapshot.activeMeds.map((med) => (
                    <li
                      key={med.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-2"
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
                </ul>
              </div>
            </>
          ) : (
            <p className="text-xs text-on-surface-variant">
              Medication snapshot was not attached to this session.
            </p>
          )}
        </aside>
      </div>
    </div>
  );
}
