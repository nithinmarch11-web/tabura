"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { getMedications } from "@/app/actions/medications";

type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];

interface DoctorSummaryModalProps {
    isOpen: boolean;
    onClose: () => void;
    medications: DbMedication[];
    periodLabel?: string;
}

function formatDate(value: Date | string | null | undefined): string {
    if (!value) return "Ongoing";
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
    });
}

export default function DoctorSummaryModal({
    isOpen,
    onClose,
    medications,
    periodLabel = "Full Clinical Record",
}: DoctorSummaryModalProps) {
    const [mounted, setMounted] = useState(false);
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = "";
        };
    }, [isOpen, onClose]);

    if (!isOpen || !mounted) return null;

    const activeMeds = medications.filter(
        (m) => (m.status ?? "ACTIVE") !== "COMPLETED"
    );
    const completedMeds = medications.filter(
        (m) => (m.status ?? "ACTIVE") === "COMPLETED"
    );
    const flaggedMeds = medications.filter(
        (m) => m.outcomeNotes && m.outcomeNotes.trim().length > 0
    );

    const totalLogs = medications.reduce((acc, m) => acc + m.doseLogs.length, 0);
    const takenLogs = medications.reduce(
        (acc, m) => acc + m.doseLogs.filter((d) => d.status === "TAKEN").length,
        0
    );
    const adherenceRate =
        totalLogs > 0 ? Math.round((takenLogs / totalLogs) * 100) : 100;

    const generatedDate = new Date().toLocaleDateString("en-US", {
        month: "long",
        day: "2-digit",
        year: "numeric",
    });

    const handleCopyPlainText = async () => {
        const lines = [
            `TABURA — PHYSICIAN VISIT SUMMARY (${generatedDate})`,
            `Scope: ${periodLabel} | Overall Adherence: ${adherenceRate}% (${takenLogs}/${totalLogs} doses)`,
            "",
            `ACTIVE MEDICATIONS (${activeMeds.length}):`,
            ...(activeMeds.length > 0
                ? activeMeds.map(
                    (m) =>
                        `- ${m.name} ${m.dosage} | ${m.frequency}${m.instructions ? ` (${m.instructions})` : ""
                        } | Supply: ${m.stockCount} left`
                )
                : ["- None currently active"]),
            "",
            ...(completedMeds.length > 0
                ? [
                    `RECENTLY COMPLETED COURSES (${completedMeds.length}):`,
                    ...completedMeds.map(
                        (m) =>
                            `- ${m.name} ${m.dosage} (${formatDate(
                                m.createdAt
                            )} to ${formatDate(m.endedAt)})`
                    ),
                    "",
                ]
                : []),
            ...(flaggedMeds.length > 0
                ? [
                    "CLINICAL & REACTION NOTES:",
                    ...flaggedMeds.map((m) => `- ${m.name}: ${m.outcomeNotes}`),
                ]
                : []),
        ];

        try {
            await navigator.clipboard.writeText(lines.join("\n"));
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
        } catch {
            // Ignore clipboard failure
        }
    };

    return createPortal(
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 print:p-0 print:static print:block">
            {/* Print stylesheet so only the clean clinical sheet prints */}
            <style jsx global>{`
        @media print {
          body > *:not(.doctor-summary-portal) {
            display: none !important;
          }
          .doctor-summary-portal {
            position: static !important;
            inset: auto !important;
            padding: 0 !important;
            background: white !important;
          }
        }
      `}</style>

            <div
                onClick={onClose}
                className="fixed inset-0 bg-[#041e1d]/60 backdrop-blur-sm animate-backdrop-in print:hidden"
            />

            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="doctor-summary-title"
                className="doctor-summary-portal relative z-10 w-full max-w-3xl max-h-[92vh] overflow-y-auto bg-white text-slate-900 border border-outline-variant/40 rounded-3xl shadow-2xl p-6 sm:p-8 print:max-h-none print:shadow-none print:border-none print:rounded-none"
            >
                {/* Top Action Bar (Hidden when printing) */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-slate-200 print:hidden">
                    <div className="flex items-center gap-2">
                        <span className="material-symbols-outlined text-secondary text-xl">
                            clinical_notes
                        </span>
                        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                            Physician Handoff Preview
                        </span>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void handleCopyPlainText()}
                            className="px-3.5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-sm">
                                {copied ? "check" : "content_copy"}
                            </span>
                            <span>{copied ? "Copied Text" : "Copy Summary"}</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => window.print()}
                            className="px-4 py-2 rounded-full bg-primary text-on-primary hover:bg-primary-container text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-sm text-secondary-fixed">
                                print
                            </span>
                            <span>Print / Save PDF</span>
                        </button>

                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="Close summary"
                            className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600 cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-[18px]">close</span>
                        </button>
                    </div>
                </div>

                {/* Printable Clinical Document Header */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-slate-900">
                    <div>
                        <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-md bg-emerald-950 text-emerald-300 text-[11px] font-bold tracking-wider uppercase">
                                Tabura Health Record
                            </span>
                            <span className="text-xs text-slate-500 font-medium">
                                {periodLabel}
                            </span>
                        </div>
                        <h2
                            id="doctor-summary-title"
                            className="text-2xl font-extrabold text-slate-900 mt-1.5"
                        >
                            Physician Visit Medication Summary
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5">
                            Generated on {generatedDate} • Self-Managed Regimen &amp; Adherence Log
                        </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center bg-slate-50 border border-slate-200 rounded-2xl p-3 shrink-0">
                        <div className="px-2">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                                Active
                            </span>
                            <span className="text-lg font-extrabold text-slate-900">
                                {activeMeds.length}
                            </span>
                        </div>
                        <div className="px-2 border-x border-slate-200">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                                Adherence
                            </span>
                            <span className="text-lg font-extrabold text-emerald-700">
                                {adherenceRate}%
                            </span>
                        </div>
                        <div className="px-2">
                            <span className="text-[10px] font-bold uppercase text-slate-500 block">
                                Archived
                            </span>
                            <span className="text-lg font-extrabold text-slate-900">
                                {completedMeds.length}
                            </span>
                        </div>
                    </div>
                </div>

                {/* Section 1: Active Medications Table */}
                <div className="mt-6">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                        1. Current Active Medications ({activeMeds.length})
                    </h3>

                    {activeMeds.length === 0 ? (
                        <p className="text-xs text-slate-500 bg-slate-50 p-4 rounded-xl border border-slate-200">
                            No active medications currently recorded.
                        </p>
                    ) : (
                        <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                        <th className="py-2.5 px-3.5 font-bold">Medication</th>
                                        <th className="py-2.5 px-3.5 font-bold">Dosage</th>
                                        <th className="py-2.5 px-3.5 font-bold">Schedule</th>
                                        <th className="py-2.5 px-3.5 font-bold">Instructions</th>
                                        <th className="py-2.5 px-3.5 font-bold text-right">Supply</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-200">
                                    {activeMeds.map((med) => (
                                        <tr key={med.id}>
                                            <td className="py-2.5 px-3.5 font-bold text-slate-900">
                                                {med.name}
                                                {med.condition && (
                                                    <span className="block text-[11px] font-normal text-slate-500">
                                                        {med.condition}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-2.5 px-3.5 font-semibold text-slate-800">
                                                {med.dosage}
                                            </td>
                                            <td className="py-2.5 px-3.5 text-slate-700">
                                                {med.frequency}
                                                {Array.isArray(med.scheduleTimes) &&
                                                    med.scheduleTimes.length > 0 && (
                                                        <span className="block text-[11px] text-slate-500">
                                                            {med.scheduleTimes.join(", ")}
                                                        </span>
                                                    )}
                                            </td>
                                            <td className="py-2.5 px-3.5 text-slate-700">
                                                {med.instructions || "As directed"}
                                            </td>
                                            <td className="py-2.5 px-3.5 text-right font-semibold text-slate-800">
                                                {med.stockCount} left
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>

                {/* Section 2: Completed Courses */}
                {completedMeds.length > 0 && (
                    <div className="mt-6">
                        <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                            2. Completed &amp; Archived Courses ({completedMeds.length})
                        </h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {completedMeds.map((med) => (
                                <div
                                    key={med.id}
                                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                                >
                                    <p className="font-bold text-slate-900">
                                        {med.name} ({med.dosage})
                                    </p>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                        {formatDate(med.createdAt)} → {formatDate(med.endedAt)} •{" "}
                                        {med.frequency}
                                    </p>
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {/* Section 3: Clinical & Reaction Notes */}
                <div className="mt-6">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700 mb-3">
                        {completedMeds.length > 0 ? "3." : "2."} Documented Clinical &amp;
                        Reaction Notes
                    </h3>
                    {flaggedMeds.length === 0 ? (
                        <p className="text-xs text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                            No adverse reactions or discontinuation notes recorded across logged
                            prescriptions.
                        </p>
                    ) : (
                        <div className="space-y-2">
                            {flaggedMeds.map((med) => (
                                <div
                                    key={med.id}
                                    className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs"
                                >
                                    <span className="font-bold text-slate-900">
                                        {med.name} ({med.dosage}):{" "}
                                    </span>
                                    <span className="text-slate-700">{med.outcomeNotes}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Footer Disclaimer */}
                <div className="mt-8 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                        Generated by Tabura Personal Medication Manager • Verified from local
                        dose logs
                    </span>
                    <span>For clinical consultation review</span>
                </div>
            </div>
        </div>,
        document.body
    );
}