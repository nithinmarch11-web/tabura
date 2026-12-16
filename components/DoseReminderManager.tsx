"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { logDose } from "@/app/actions/medications";
import { playChime, triggerDesktopNotification } from "@/lib/chime";

interface DueDoseAlert {
    slotKey: string;
    medicationId: string;
    doseLogId?: string;
    name: string;
    dosage: string;
    timeLabel: string;
    instructions: string;
    scheduledAt: string;
    isCritical: boolean;
}

export default function DoseReminderManager() {
    const router = useRouter();
    const [activeAlert, setActiveAlert] = useState<DueDoseAlert | null>(null);
    const [busy, setBusy] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);

    const alertedKeysRef = useRef<Set<string>>(new Set());
    const dismissedKeysRef = useRef<Set<string>>(new Set());
    const isMountedRef = useRef(true);

    const checkReminders = useCallback(async () => {
        if (
            typeof document !== "undefined" &&
            document.visibilityState === "hidden"
        ) {
            return;
        }

        try {
            const res = await fetch("/api/reminders/active", { cache: "no-store" });
            if (!res.ok || !isMountedRef.current) return;

            const data = await res.json();
            const dueDoses: DueDoseAlert[] = data.dueDoses ?? [];
            const chimeType: string = data.settings?.chimeType ?? "zen";

            const visibleDoses = dueDoses.filter(
                (dose) =>
                    !dismissedKeysRef.current.has(`${dose.slotKey}-${dose.scheduledAt}`)
            );

            if (visibleDoses.length === 0) {
                setActiveAlert(null);
                return;
            }

            const nextDose = visibleDoses[0];
            setActiveAlert(nextDose);

            const alertInstanceKey = `${nextDose.slotKey}-${nextDose.scheduledAt}`;
            if (!alertedKeysRef.current.has(alertInstanceKey)) {
                alertedKeysRef.current.add(alertInstanceKey);
                playChime(chimeType);
                void triggerDesktopNotification(
                    `Time for ${nextDose.name} (${nextDose.dosage})`,
                    `Scheduled at ${nextDose.timeLabel} • ${nextDose.instructions}`
                );
            }
        } catch {
            // Ignore transient network errors
        }
    }, []);

    useEffect(() => {
        isMountedRef.current = true;
        void checkReminders();
        const interval = window.setInterval(() => {
            void checkReminders();
        }, 30000);

        return () => {
            isMountedRef.current = false;
            window.clearInterval(interval);
        };
    }, [checkReminders]);

    const handleMarkTaken = async () => {
        if (!activeAlert || busy) return;
        setBusy(true);
        setActionError(null);
        try {
            await logDose({
                medicationId: activeAlert.medicationId,
                doseLogId: activeAlert.doseLogId,
                scheduledAt: activeAlert.scheduledAt,
                takenAt: new Date().toISOString(),
                status: "TAKEN",
            });
            dismissedKeysRef.current.delete(
                `${activeAlert.slotKey}-${activeAlert.scheduledAt}`
            );
            setActiveAlert(null);
            router.refresh();
        } catch (err) {
            if (isMountedRef.current) {
                setActionError(
                    err instanceof Error ? err.message : "Could not mark dose as taken."
                );
            }
        } finally {
            if (isMountedRef.current) {
                setBusy(false);
            }
        }
    };

    const handleSnooze15m = async () => {
        if (!activeAlert || busy) return;
        setBusy(true);
        setActionError(null);
        try {
            const snoozedAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
            await logDose({
                medicationId: activeAlert.medicationId,
                doseLogId: activeAlert.doseLogId,
                scheduledAt: snoozedAt,
                takenAt: null,
                status: "PENDING",
            });
            setActiveAlert(null);
            router.refresh();
        } catch (err) {
            if (isMountedRef.current) {
                setActionError(
                    err instanceof Error ? err.message : "Could not snooze reminder."
                );
            }
        } finally {
            if (isMountedRef.current) {
                setBusy(false);
            }
        }
    };

    const handleDismiss = () => {
        if (!activeAlert) return;
        dismissedKeysRef.current.add(
            `${activeAlert.slotKey}-${activeAlert.scheduledAt}`
        );
        setActionError(null);
        setActiveAlert(null);
    };

    if (!activeAlert) return null;

    return (
        <div
            role="alert"
            className="fixed bottom-5 right-5 z-50 w-full max-w-sm rounded-3xl bg-primary-container text-white border border-secondary-fixed/40 p-5 shadow-2xl animate-enter"
        >
            <div className="flex items-start justify-between gap-3 mb-3">
                <div className="flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-2xl bg-secondary-fixed text-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-[22px] font-bold animate-bounce">
                            notifications_active
                        </span>
                    </div>
                    <div>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-secondary-fixed block">
                            Dose Window Active • {activeAlert.timeLabel}
                        </span>
                        <h4 className="text-base font-extrabold text-white">
                            {activeAlert.name}{" "}
                            <span className="text-secondary-fixed font-bold">
                                {activeAlert.dosage}
                            </span>
                        </h4>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={handleDismiss}
                    className="text-primary-fixed-dim hover:text-white p-1 cursor-pointer"
                    aria-label="Dismiss alert"
                >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
            </div>

            <p className="text-xs text-primary-fixed-dim mb-4">
                {activeAlert.instructions}
            </p>

            {actionError && (
                <p className="text-[11px] text-amber-200 bg-white/10 rounded-xl px-3 py-2 mb-3">
                    {actionError}
                </p>
            )}

            <div className="flex items-center gap-2">
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleMarkTaken()}
                    className="flex-1 py-2.5 px-4 rounded-full bg-secondary-fixed hover:bg-secondary-fixed-dim text-primary font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-60"
                >
                    <span className="material-symbols-outlined text-[16px]">
                        check_circle
                    </span>
                    <span>{busy ? "Logging..." : "Mark Taken"}</span>
                </button>
                <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSnooze15m()}
                    className="py-2.5 px-4 rounded-full bg-white/10 hover:bg-white/20 text-white font-semibold text-xs flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                    <span className="material-symbols-outlined text-[16px]">snooze</span>
                    <span>Snooze 15m</span>
                </button>
            </div>
        </div>
    );
}