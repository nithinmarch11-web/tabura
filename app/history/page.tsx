"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import DoctorSummaryModal from "@/components/DoctorSummaryModal";
import { ActionButton, ToastBanner } from "@/components/MotionUI";
import {
    deleteMedication,
    getMedications,
    reactivateMedicationCourse,
} from "@/app/actions/medications";

type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];

function formatMonthYear(value: Date | string | null | undefined): string {
    if (!value) return "ONGOING";
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d
        .toLocaleDateString("en-US", { month: "short", year: "numeric" })
        .toUpperCase();
}

function formatShortDate(value: Date | string | null | undefined): string {
    if (!value) return "Present";
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
    });
}

function getCourseDuration(
    start: Date | string,
    end: Date | string | null | undefined
): string {
    const s = new Date(start);
    const e = end ? new Date(end) : new Date();
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return "—";
    const days = Math.max(
        1,
        Math.ceil((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24))
    );
    return `${days}-day course`;
}

function hasReactionNote(notes: string | null | undefined): boolean {
    if (!notes) return false;
    const lower = notes.toLowerCase();
    return (
        lower.includes("allerg") ||
        lower.includes("rash") ||
        lower.includes("side effect") ||
        lower.includes("reaction") ||
        lower.includes("nausea") ||
        lower.includes("drows") ||
        lower.includes("dizz") ||
        lower.includes("stopped") ||
        lower.includes("discontinu")
    );
}

export default function TreatmentHistoryPage() {
    const [meds, setMeds] = useState<DbMedication[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [selectedYear, setSelectedYear] = useState<string>("All");
    const [activeTab, setActiveTab] = useState<
        "all" | "completed" | "active" | "reactions"
    >("all");
    const [searchQuery, setSearchQuery] = useState("");
    const [actionId, setActionId] = useState<string | null>(null);
    const [toastMsg, setToastMsg] = useState<string | null>(null);
    const [isSummaryOpen, setIsSummaryOpen] = useState(false);

    const toastTimerRef = useRef<number | null>(null);

    const showToast = useCallback((msg: string) => {
        if (toastTimerRef.current !== null) {
            window.clearTimeout(toastTimerRef.current);
        }
        setToastMsg(msg);
        toastTimerRef.current = window.setTimeout(() => {
            setToastMsg(null);
            toastTimerRef.current = null;
        }, 3200);
    }, []);

    useEffect(() => {
        return () => {
            if (toastTimerRef.current !== null) {
                window.clearTimeout(toastTimerRef.current);
            }
        };
    }, []);

    const loadData = useCallback(async () => {
        try {
            const rows = await getMedications();
            setMeds(rows);
        } finally {
            setIsLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadData();
    }, [loadData]);

    const years = useMemo(() => {
        const set = new Set<string>();
        meds.forEach((m) => {
            const y = new Date(m.endedAt ?? m.createdAt).getFullYear();
            if (!Number.isNaN(y)) set.add(String(y));
        });
        return ["All", ...Array.from(set).sort((a, b) => Number(b) - Number(a))];
    }, [meds]);

    const activeMeds = meds.filter((m) => (m.status ?? "ACTIVE") !== "COMPLETED");
    const completedMeds = meds.filter(
        (m) => (m.status ?? "ACTIVE") === "COMPLETED"
    );
    const reactionMeds = meds.filter((m) => hasReactionNote(m.outcomeNotes));

    const totalDosesLogged = meds.reduce((acc, m) => acc + m.doseLogs.length, 0);
    const totalDosesTaken = meds.reduce(
        (acc, m) => acc + m.doseLogs.filter((d) => d.status === "TAKEN").length,
        0
    );
    const overallAdherence =
        totalDosesLogged > 0
            ? Math.round((totalDosesTaken / totalDosesLogged) * 100)
            : 100;

    const completionRate =
        meds.length > 0 ? Math.round((completedMeds.length / meds.length) * 100) : 0;

    const filteredTimeline = meds.filter((m) => {
        const isCompleted = (m.status ?? "ACTIVE") === "COMPLETED";
        if (activeTab === "completed" && !isCompleted) return false;
        if (activeTab === "active" && isCompleted) return false;
        if (activeTab === "reactions" && !hasReactionNote(m.outcomeNotes)) return false;

        if (selectedYear !== "All") {
            const y = String(new Date(m.endedAt ?? m.createdAt).getFullYear());
            if (y !== selectedYear) return false;
        }

        const q = searchQuery.toLowerCase();
        if (!q) return true;
        return (
            m.name.toLowerCase().includes(q) ||
            m.dosage.toLowerCase().includes(q) ||
            (m.condition ?? "").toLowerCase().includes(q) ||
            (m.outcomeNotes ?? "").toLowerCase().includes(q) ||
            (m.instructions ?? "").toLowerCase().includes(q)
        );
    });

    const handleReactivate = async (id: string, name: string) => {
        setActionId(id);
        try {
            await reactivateMedicationCourse(id);
            await loadData();
            showToast(`Restored ${name} to Active Medications`);
        } catch (err) {
            showToast(
                err instanceof Error ? err.message : `Could not restore ${name}`
            );
        } finally {
            setActionId(null);
        }
    };

    const handleDelete = async (id: string, name: string) => {
        setActionId(id);
        try {
            await deleteMedication(id);
            await loadData();
            showToast(`Deleted ${name} from records`);
        } catch (err) {
            showToast(
                err instanceof Error ? err.message : `Could not delete ${name}`
            );
        } finally {
            setActionId(null);
        }
    };

    return (
        <AppShell
            title="Treatment History"
            subtitle="Chronological Prescription Archive • Clinical Outcomes & Reaction Log"
        >
            <div className="flex flex-col w-full gap-6">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div>
                        <h1 className="text-3xl font-extrabold text-primary tracking-tight">
                            Treatment History
                        </h1>
                        <p className="text-xs text-on-surface-variant mt-1">
                            Complete chronological archive of past prescriptions,
                            short-course therapies, and clinical outcomes
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 print:hidden">
                        <div className="flex items-center bg-surface-container-lowest p-1 rounded-full border border-surface-variant/40">
                            {years.map((yr) => (
                                <button
                                    key={yr}
                                    type="button"
                                    onClick={() => setSelectedYear(yr)}
                                    className={`px-3 py-1 rounded-full text-xs font-bold transition-colors cursor-pointer ${selectedYear === yr
                                        ? "bg-primary text-on-primary shadow-xs"
                                        : "text-on-surface-variant hover:text-primary"
                                        }`}
                                >
                                    {yr}
                                </button>
                            ))}
                        </div>

                        <button
                            type="button"
                            onClick={() => setIsSummaryOpen(true)}
                            className="px-4 py-2 rounded-full bg-primary text-on-primary hover:bg-primary-container text-xs font-bold shadow-sm flex items-center gap-1.5 press-scale cursor-pointer"
                        >
                            <span className="material-symbols-outlined text-base text-secondary-fixed">
                                picture_as_pdf
                            </span>
                            <span>Export Clinical PDF</span>
                        </button>
                    </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs">
                        <span className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                            Total Courses Logged
                        </span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-primary">
                                {meds.length} Prescription{meds.length === 1 ? "" : "s"}
                            </span>
                        </div>
                        <span className="text-[11px] text-secondary font-semibold mt-1 block">
                            {activeMeds.length} active • {completedMeds.length} archived
                        </span>
                    </div>

                    <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs">
                        <span className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                            Completed Regimens
                        </span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-primary">
                                {completionRate}%
                            </span>
                            <span className="text-xs text-on-surface-variant">
                                ({completedMeds.length} of {meds.length})
                            </span>
                        </div>
                        <span className="text-[11px] text-on-surface-variant mt-1 block">
                            Full course history preserved
                        </span>
                    </div>

                    <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs">
                        <span className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                            Dose Adherence Rate
                        </span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-primary">
                                {overallAdherence}%
                            </span>
                            <span className="text-xs text-on-surface-variant">logged</span>
                        </div>
                        <span className="text-[11px] text-secondary font-semibold mt-1 block">
                            {totalDosesTaken} of {totalDosesLogged} scheduled doses taken
                        </span>
                    </div>

                    <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs">
                        <span className="text-[11px] font-semibold text-on-surface-variant block mb-1">
                            Documented Reactions / Notes
                        </span>
                        <div className="flex items-baseline gap-2">
                            <span className="text-2xl font-extrabold text-error">
                                {reactionMeds.length} Flagged
                            </span>
                        </div>
                        <span className="text-[11px] text-on-surface-variant mt-1 block">
                            {reactionMeds.length > 0
                                ? `${reactionMeds[0].name} reaction logged`
                                : "No adverse side effects logged"}
                        </span>
                    </div>
                </div>

                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 print:hidden">
                    <div className="flex flex-wrap items-center gap-2">
                        {[
                            { id: "all" as const, label: `All Records (${meds.length})` },
                            {
                                id: "completed" as const,
                                label: `Completed Courses (${completedMeds.length})`,
                            },
                            {
                                id: "active" as const,
                                label: `Ongoing Active (${activeMeds.length})`,
                            },
                            {
                                id: "reactions" as const,
                                label: `Reaction Notes (${reactionMeds.length})`,
                            },
                        ].map((tab) => (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`px-4 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${activeTab === tab.id
                                    ? "bg-primary text-on-primary shadow-xs"
                                    : "bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-high border border-surface-variant/40"
                                    }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>

                    <div className="relative w-full lg:w-72">
                        <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-base">
                            search
                        </span>
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            placeholder="Filter by drug, condition, or note..."
                            className="w-full pl-9 pr-4 py-1.5 rounded-full bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-secondary"
                        />
                    </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-8">
                        {isLoading ? (
                            <div className="bg-surface-container-lowest rounded-3xl p-8 text-center text-xs text-on-surface-variant border border-surface-variant/40">
                                Loading chronological treatment timeline...
                            </div>
                        ) : filteredTimeline.length === 0 ? (
                            <div className="bg-surface-container-lowest rounded-3xl p-10 border border-surface-variant/40 text-center">
                                <div className="w-12 h-12 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center mx-auto mb-3">
                                    <span className="material-symbols-outlined text-2xl">
                                        history_edu
                                    </span>
                                </div>
                                <h3 className="text-base font-bold text-primary mb-1">
                                    {meds.length === 0
                                        ? "No prescriptions in your history yet"
                                        : "No matching records for this filter"}
                                </h3>
                                <p className="text-xs text-on-surface-variant max-w-md mx-auto mb-4">
                                    Add a medication or archive a finished course from{" "}
                                    <Link
                                        href="/medications"
                                        className="text-secondary font-bold underline"
                                    >
                                        My Medications
                                    </Link>{" "}
                                    using <strong>Complete &amp; Archive Course</strong> to build
                                    your clinical timeline.
                                </p>
                            </div>
                        ) : (
                            <div className="relative pl-6 border-l-2 border-surface-variant/60 space-y-4">
                                {filteredTimeline.map((med) => {
                                    const isCompleted = (med.status ?? "ACTIVE") === "COMPLETED";
                                    const isReaction = hasReactionNote(med.outcomeNotes);
                                    const takenCount = med.doseLogs.filter(
                                        (d) => d.status === "TAKEN"
                                    ).length;
                                    const totalLogs = med.doseLogs.length;
                                    const adherencePct =
                                        totalLogs > 0
                                            ? Math.round((takenCount / totalLogs) * 100)
                                            : null;

                                    const dotColor = isReaction
                                        ? "bg-error"
                                        : isCompleted
                                            ? "bg-secondary"
                                            : "bg-primary";

                                    const badgeClass = isReaction
                                        ? "bg-red-100 text-red-800"
                                        : isCompleted
                                            ? "bg-secondary-fixed/30 text-primary"
                                            : "bg-primary/10 text-primary";

                                    const badgeLabel = isReaction
                                        ? "Reaction Noted"
                                        : isCompleted
                                            ? "Completed"
                                            : "Active Course";

                                    return (
                                        <div
                                            key={med.id}
                                            className="relative bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs hover:shadow-sm transition-shadow"
                                        >
                                            <span
                                                className={`w-3 h-3 rounded-full ring-4 ring-surface ${dotColor} absolute -left-[31px] top-6`}
                                            />

                                            <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
                                                <div>
                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-on-surface-variant block">
                                                        {formatMonthYear(med.endedAt ?? med.createdAt)} •{" "}
                                                        {formatShortDate(med.createdAt)} →{" "}
                                                        {formatShortDate(med.endedAt)}
                                                    </span>
                                                    <h3 className="text-base font-bold text-primary mt-0.5">
                                                        {med.name}{" "}
                                                        <span className="font-semibold text-on-surface">
                                                            {med.dosage}
                                                        </span>
                                                        {med.condition && (
                                                            <span className="text-xs font-normal text-on-surface-variant">
                                                                {" "}
                                                                — {med.condition}
                                                            </span>
                                                        )}
                                                    </h3>
                                                </div>

                                                <span
                                                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}
                                                >
                                                    {badgeLabel}
                                                </span>
                                            </div>

                                            <div className="flex flex-wrap items-center gap-4 text-[11px] text-on-surface-variant mb-3">
                                                <span className="flex items-center gap-1">
                                                    <span className="material-symbols-outlined text-xs text-secondary">
                                                        schedule
                                                    </span>
                                                    {med.frequency}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <span className="material-symbols-outlined text-xs text-secondary">
                                                        calendar_month
                                                    </span>
                                                    {getCourseDuration(med.createdAt, med.endedAt)}
                                                </span>
                                                <span className="flex items-center gap-1">
                                                    <span className="material-symbols-outlined text-xs text-secondary">
                                                        verified
                                                    </span>
                                                    {adherencePct !== null
                                                        ? `${adherencePct}% adherence (${takenCount}/${totalLogs})`
                                                        : "Started regimen"}
                                                </span>
                                            </div>

                                            <div className="bg-surface-container-low rounded-xl p-3 border border-surface-variant/30 text-xs text-on-surface flex items-start gap-2">
                                                <span className="material-symbols-outlined text-sm text-secondary mt-0.5">
                                                    clinical_notes
                                                </span>
                                                <div>
                                                    <span className="font-bold text-primary">
                                                        Clinical Note:{" "}
                                                    </span>
                                                    <span className="text-on-surface-variant">
                                                        {med.outcomeNotes ||
                                                            med.instructions ||
                                                            "Taken as directed with no adverse side effects recorded."}
                                                    </span>
                                                </div>
                                            </div>

                                            {isCompleted && (
                                                <div className="flex items-center justify-end gap-2 mt-3 pt-2.5 border-t border-surface-variant/30 print:hidden">
                                                    <ActionButton
                                                        type="button"
                                                        isLoading={actionId === med.id}
                                                        loadingLabel="Restoring..."
                                                        onClick={() =>
                                                            void handleReactivate(med.id, med.name)
                                                        }
                                                        className="px-3 py-1 rounded-full bg-secondary-fixed/25 hover:bg-secondary-fixed text-primary text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                                    >
                                                        <span className="material-symbols-outlined text-xs">
                                                            restart_alt
                                                        </span>
                                                        <span>Restart Course</span>
                                                    </ActionButton>
                                                    <button
                                                        type="button"
                                                        disabled={actionId === med.id}
                                                        onClick={() => void handleDelete(med.id, med.name)}
                                                        className="px-3 py-1 rounded-full bg-error-container/20 hover:bg-error-container/40 text-error text-[11px] font-semibold cursor-pointer"
                                                    >
                                                        Delete
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    <div className="lg:col-span-4 space-y-5">
                        <div className="bg-surface-container-lowest rounded-2xl p-5 border border-surface-variant/40 shadow-xs">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-xs font-bold uppercase tracking-wider text-primary">
                                    Active Regimen Snapshot
                                </h3>
                                <Link
                                    href="/medications"
                                    className="text-[11px] font-bold text-secondary hover:underline print:hidden"
                                >
                                    Manage →
                                </Link>
                            </div>

                            {activeMeds.length === 0 ? (
                                <p className="text-xs text-on-surface-variant">
                                    No active medications currently scheduled.
                                </p>
                            ) : (
                                <div className="space-y-2.5">
                                    {activeMeds.slice(0, 4).map((m) => (
                                        <div
                                            key={m.id}
                                            className="flex items-center justify-between p-2.5 rounded-xl bg-surface-container-low border border-surface-variant/30"
                                        >
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-primary truncate">
                                                    {m.name}
                                                </p>
                                                <p className="text-[11px] text-on-surface-variant truncate">
                                                    {m.dosage} • {m.frequency}
                                                </p>
                                            </div>
                                            <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-[10px] font-bold shrink-0">
                                                {m.stockCount} left
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="bg-primary text-on-primary rounded-2xl p-5 shadow-sm space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-secondary-fixed">
                                    Clinical Outcome Highlights
                                </span>
                                <span className="material-symbols-outlined text-base text-secondary-fixed">
                                    trending_up
                                </span>
                            </div>

                            <div className="p-3 rounded-xl bg-primary-container/80 border border-white/10">
                                <span className="text-[10px] uppercase tracking-wider text-primary-fixed-dim block">
                                    Overall Regimen Adherence
                                </span>
                                <span className="text-xl font-extrabold text-white">
                                    {overallAdherence}%{" "}
                                    <span className="text-xs font-normal text-secondary-fixed">
                                        ({totalDosesTaken} doses logged)
                                    </span>
                                </span>
                            </div>

                            <div className="p-3 rounded-xl bg-primary-container/80 border border-white/10">
                                <span className="text-[10px] uppercase tracking-wider text-primary-fixed-dim block">
                                    Archived Short-Term Courses
                                </span>
                                <span className="text-xl font-extrabold text-white">
                                    {completedMeds.length}{" "}
                                    <span className="text-xs font-normal text-primary-fixed-dim">
                                        completed courses on file
                                    </span>
                                </span>
                            </div>
                        </div>

                        <div className="bg-red-50/90 border border-red-200 rounded-2xl p-5 space-y-2.5">
                            <div className="flex items-center justify-between text-red-900">
                                <span className="text-xs font-bold">
                                    Reaction &amp; Side-Effect Record
                                </span>
                                <span className="material-symbols-outlined text-base text-error">
                                    warning
                                </span>
                            </div>

                            {reactionMeds.length === 0 ? (
                                <p className="text-xs text-red-950/80 leading-relaxed">
                                    No drug allergies or adverse reactions have been flagged in
                                    your archived notes yet.
                                </p>
                            ) : (
                                <div className="space-y-2">
                                    {reactionMeds.map((rm) => (
                                        <div
                                            key={rm.id}
                                            className="p-2.5 rounded-xl bg-white/80 border border-red-200 text-xs"
                                        >
                                            <p className="font-bold text-red-900">
                                                {rm.name} ({rm.dosage})
                                            </p>
                                            <p className="text-[11px] text-red-950/80 mt-0.5">
                                                {rm.outcomeNotes}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                <DoctorSummaryModal
                    isOpen={isSummaryOpen}
                    onClose={() => setIsSummaryOpen(false)}
                    medications={meds}
                    periodLabel={
                        selectedYear === "All" ? "All Logged Years" : `Year ${selectedYear}`
                    }
                />

                <ToastBanner
                    message={toastMsg}
                    subtitle="Updated Longitudinal Health Record"
                    onDismiss={() => setToastMsg(null)}
                />
            </div>
        </AppShell>
    );
}