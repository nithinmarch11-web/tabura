"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { ActionButton, SegmentedTabs, ToastBanner } from "@/components/MotionUI";
import {
  getRefillsData,
  requestRefill,
  updateRefillStatus,
} from "@/app/actions/refills";

type RefillsPayload = Awaited<ReturnType<typeof getRefillsData>>;
type RefillMedication = RefillsPayload["medications"][number];
type RefillRequestRow = RefillsPayload["refillRequests"][number];

const ACTIVE_REFILL_STATUSES = new Set(["PENDING", "APPROVED", "DISPENSED"]);

function formatShortDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function getStepProgress(status: string): number {
  if (status === "PENDING") return 1;
  if (status === "APPROVED") return 2;
  if (status === "DISPENSED") return 3;
  if (status === "FULFILLED") return 4;
  return 0;
}

function getDaysRunwayLabel(
  stockCount: number,
  frequency: string,
  durationDays?: number | null
): string {
  if (durationDays && durationDays > 0) {
    return `${durationDays}-day course`;
  }
  const lower = frequency.toLowerCase();
  if (lower.includes("prn") || lower.includes("as needed")) return "PRN supply";
  const daily =
    lower.includes("3x") || lower.includes("three")
      ? 3
      : lower.includes("twice") || lower.includes("2x")
        ? 2
        : 1;
  const days = Math.floor(stockCount / daily);
  return days <= 0 ? "Out today" : `~${days} day${days === 1 ? "" : "s"} left`;
}

export default function RefillsPage() {
  const [medications, setMedications] = useState<RefillMedication[]>([]);
  const [refillRequests, setRefillRequests] = useState<RefillRequestRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [deliveryPreference, setDeliveryPreference] = useState<
    "courier" | "pickup"
  >("courier");
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [fulfillingId, setFulfillingId] = useState<string | null>(null);
  const [isConnectingChat, setIsConnectingChat] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const chatTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (chatTimerRef.current !== null) {
        window.clearTimeout(chatTimerRef.current);
      }
    };
  }, []);

  const refreshRefills = useCallback(async () => {
    const data = await getRefillsData();
    setMedications(data.medications);
    setRefillRequests(data.refillRequests);
  }, []);

  useEffect(() => {
    let active = true;
    getRefillsData()
      .then((data) => {
        if (!active) return;
        setMedications(data.medications);
        setRefillRequests(data.refillRequests);
      })
      .catch(() => {
        if (!active) return;
        showToast("Unable to load refill inventory");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [showToast]);

  const handleRequestRefill = async (med: RefillMedication) => {
    if (requestingId) return;
    setRequestingId(med.id);
    try {
      const pharmacyLabel =
        deliveryPreference === "courier"
          ? "Walgreens #4912 (Courier)"
          : "Walgreens #4912 (Store Pickup)";
      await requestRefill({
        medicationId: med.id,
        quantity: 30,
        pharmacy: pharmacyLabel,
      });
      await refreshRefills();
      showToast(
        `Express refill order submitted for ${med.name} to ${pharmacyLabel}`
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to submit refill request"
      );
    } finally {
      setRequestingId(null);
    }
  };

  const handleMarkFulfilled = async (refillId: string, medName: string) => {
    if (fulfillingId) return;
    setFulfillingId(refillId);
    try {
      await updateRefillStatus({ refillId, status: "FULFILLED" });
      await refreshRefills();
      showToast(`Refill fulfilled for ${medName} — supply updated`);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : "Failed to update refill status"
      );
    } finally {
      setFulfillingId(null);
    }
  };

  const handleLivePharmacist = () => {
    if (isConnectingChat) return;
    if (chatTimerRef.current !== null) {
      window.clearTimeout(chatTimerRef.current);
    }
    setIsConnectingChat(true);
    chatTimerRef.current = window.setTimeout(() => {
      chatTimerRef.current = null;
      setIsConnectingChat(false);
      showToast(
        "Connected to Walgreens #4912 pharmacist desk (Dr. Marcus Vance)"
      );
    }, 550);
  };

  const urgentMeds = medications.filter(
    (m) => !m.durationDays && m.stockCount <= m.lowStockAlert
  );
  const approachingMeds = medications.filter(
    (m) =>
      !m.durationDays &&
      m.stockCount > m.lowStockAlert &&
      m.stockCount <= m.lowStockAlert + 10
  );
  const activePendingRefills = refillRequests.filter((r) =>
    ACTIVE_REFILL_STATUSES.has(r.status)
  );
  const topUrgent = urgentMeds[0] ?? null;

  const handleCopyReorderList = async () => {
    const itemsToOrder =
      urgentMeds.length > 0
        ? urgentMeds
        : medications.filter((m) => !m.durationDays).slice(0, 5);
    if (itemsToOrder.length === 0) {
      showToast(
        "All active scripts are short-course treatments — no chronic reorders needed"
      );
      return;
    }

    const lines = [
      `Tabura Pharmacy Reorder List (${new Date().toLocaleDateString()}):`,
      ...itemsToOrder.map(
        (m, idx) =>
          `${idx + 1}. ${m.name} (${m.dosage}) — ${m.stockCount} units left (${getDaysRunwayLabel(m.stockCount, m.frequency, m.durationDays)}) • Order 30 units`
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      showToast(
        `Copied ${itemsToOrder.length} item(s) to pharmacy reorder clipboard`
      );
    } catch {
      showToast("Unable to access clipboard");
    }
  };

  return (
    <AppShell
      title="Refill Alerts & Logistics"
      subtitle="Prescription & Refill Logistics • Real-Time Inventory Telemetry"
    >
      <div className="flex flex-col w-full relative">
        <div className="absolute -top-20 left-1/3 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
        <div className="absolute top-64 right-10 w-80 h-80 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none -z-10" />

        <ToastBanner
          message={toastMessage}
          subtitle="Walgreens Express Pharmacy Dispatch"
          onDismiss={() => setToastMessage(null)}
        />

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold tracking-wider uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-error" />
                Depletion Alert Monitor
              </span>
              <span className="text-on-surface-variant text-xs">•</span>
              <span className="text-on-surface-variant text-xs font-medium">
                Auto-Refill Engine Connected
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
              Refill Logistics
            </h1>
            <p className="text-sm text-on-surface-variant">
              Automated prescription synchronization prevents therapy
              interruptions.
            </p>
          </div>

          {medications.length > 0 && (
            <button
              type="button"
              onClick={() => void handleCopyReorderList()}
              className="px-4 py-2.5 rounded-full bg-surface-container-lowest border border-surface-variant/40 hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold flex items-center gap-1.5 shadow-xs press-scale cursor-pointer self-start sm:self-end"
            >
              <span className="material-symbols-outlined text-base text-secondary">
                content_copy
              </span>
              <span>Copy Pharmacy Reorder List</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
          <div className="bg-red-500/10 border border-red-500/30 rounded-3xl p-6 shadow-sm flex items-start justify-between">
            <div>
              <span className="text-xs font-bold text-red-900 uppercase tracking-wider block">
                Urgent Depletion
              </span>
              <p className="text-2xl font-black text-red-950 mt-1">
                {urgentMeds.length} Medication
                {urgentMeds.length === 1 ? "" : "s"}
              </p>
              <p className="text-xs text-red-800/80 mt-1">
                {topUrgent
                  ? `${topUrgent.name} has ${topUrgent.stockCount} units remaining (${getDaysRunwayLabel(topUrgent.stockCount, topUrgent.frequency, topUrgent.durationDays)}).`
                  : "No urgent chronic stock depletions detected."}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-red-500/20 text-red-900 flex items-center justify-center flex-shrink-0">
              <span className="material-symbols-outlined text-2xl">
                priority_high
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40 flex items-start justify-between">
            <div>
              <span className="text-xs font-bold text-on-surface-variant uppercase tracking-wider block">
                Refill Window
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                {approachingMeds.length} Approaching
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                {activePendingRefills.length} active refill request
                {activePendingRefills.length === 1 ? "" : "s"} in progress.
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-surface-container flex items-center justify-center text-primary flex-shrink-0">
              <span className="material-symbols-outlined text-2xl">
                schedule
              </span>
            </div>
          </div>

          <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40 flex items-start justify-between">
            <div>
              <span className="text-xs font-bold text-secondary uppercase tracking-wider block">
                Pharmacy Network
              </span>
              <p className="text-2xl font-black text-primary mt-1">
                Walgreens API
              </p>
              <p className="text-xs text-secondary font-medium mt-1">
                ✓ {refillRequests.length} Total Refill Order
                {refillRequests.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="w-12 h-12 rounded-2xl bg-secondary-fixed/30 text-secondary flex items-center justify-center flex-shrink-0">
              <span className="material-symbols-outlined text-2xl">
                sync_saved_locally
              </span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 flex flex-col gap-5">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-error text-xl">
                  priority_high
                </span>
                <h2 className="text-xl font-bold text-primary">
                  Active Prescription Monitor
                </h2>
              </div>
              <span className="text-xs font-semibold text-on-surface-variant bg-surface-container px-3 py-1 rounded-full">
                {medications.length} Tracked
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-4">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-surface-variant/40 animate-pulse h-36"
                  />
                ))}
              </div>
            ) : medications.length === 0 ? (
              <div className="rounded-3xl bg-surface-container-lowest p-8 shadow-sm border border-surface-variant/40 text-center">
                <h3 className="text-lg font-bold text-primary mb-1">
                  No Prescriptions Tracked
                </h3>
                <p className="text-xs text-on-surface-variant mb-4">
                  Add medications in your Digital Medicine Cabinet to monitor
                  stock and request refills.
                </p>
                <Link
                  href="/medications"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm"
                >
                  <span className="material-symbols-outlined text-base">
                    add_circle
                  </span>
                  <span>Go to My Medications</span>
                </Link>
              </div>
            ) : (
              medications.map((med) => {
                const activeRefill = med.refills.find((r) =>
                  ACTIVE_REFILL_STATUSES.has(r.status)
                );
                const isShortCourse = Boolean(
                  med.durationDays && med.durationDays > 0
                );
                const isLow =
                  !isShortCourse && med.stockCount <= med.lowStockAlert;
                const totalUnits = Math.max(med.stockCount, 30);
                const pct = Math.min(
                  100,
                  Math.round((med.stockCount / totalUnits) * 100)
                );
                const runwayLabel = getDaysRunwayLabel(
                  med.stockCount,
                  med.frequency,
                  med.durationDays
                );

                if (activeRefill) {
                  const step = getStepProgress(activeRefill.status);
                  return (
                    <div
                      key={med.id}
                      className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-surface-variant/40 hover:shadow-md transition-all relative overflow-hidden"
                    >
                      <div className="absolute left-0 top-0 bottom-0 w-2 bg-secondary" />
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pl-2">
                        <div className="flex items-start gap-4">
                          <div className="w-14 h-14 rounded-2xl bg-secondary-fixed/30 text-secondary flex flex-col items-center justify-center flex-shrink-0 font-bold">
                            <span className="material-symbols-outlined text-2xl">
                              local_shipping
                            </span>
                            <span className="text-[10px] -mt-1">
                              {activeRefill.status}
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-lg font-bold text-primary">
                                {med.name}
                              </h3>
                              <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-[10px] font-bold uppercase tracking-wider">
                                Refill {activeRefill.status}
                              </span>
                            </div>
                            <p className="text-xs text-on-surface-variant mt-0.5">
                              {med.dosage} • {med.frequency} • Qty +
                              {activeRefill.quantity}
                            </p>
                            <p className="text-xs text-on-surface-variant mt-1">
                              {activeRefill.pharmacy || "Walgreens #4912"} •
                              Requested {formatShortDate(activeRefill.requestedAt)}
                            </p>
                          </div>
                        </div>

                        <div className="sm:text-right flex flex-col items-start sm:items-end gap-2">
                          <div>
                            <span className="text-[11px] text-on-surface-variant block">
                              Remaining Stock ({runwayLabel})
                            </span>
                            <span className="text-sm font-bold text-primary">
                              {med.stockCount} units left
                            </span>
                          </div>
                          <ActionButton
                            type="button"
                            isLoading={fulfillingId === activeRefill.id}
                            loadingLabel="Fulfilling..."
                            onClick={() =>
                              void handleMarkFulfilled(activeRefill.id, med.name)
                            }
                            className="px-4 py-1.5 rounded-full bg-secondary text-on-secondary text-xs font-bold cursor-pointer shadow-xs"
                          >
                            Mark Fulfilled (+{activeRefill.quantity})
                          </ActionButton>
                        </div>
                      </div>

                      <div className="mt-5 pt-4 border-t border-surface-variant/30 pl-2">
                        <div className="grid grid-cols-4 gap-2 text-center text-[10px] font-semibold text-on-surface-variant">
                          <div className="flex flex-col items-center gap-1">
                            <span className="w-6 h-6 rounded-full bg-secondary text-on-secondary flex items-center justify-center text-xs">
                              ✓
                            </span>
                            <span>Requested</span>
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 2
                                ? "bg-secondary text-on-secondary"
                                : "bg-secondary-fixed text-primary font-bold animate-pulse"
                                }`}
                            >
                              {step >= 2 ? "✓" : "•"}
                            </span>
                            <span>Approved</span>
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 3
                                ? "bg-secondary text-on-secondary"
                                : "bg-surface-container text-on-surface-variant"
                                }`}
                            >
                              {step >= 3 ? "✓" : "3"}
                            </span>
                            <span>Dispensed</span>
                          </div>
                          <div className="flex flex-col items-center gap-1">
                            <span
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-xs ${step >= 4
                                ? "bg-secondary text-on-secondary"
                                : "bg-surface-container text-on-surface-variant"
                                }`}
                            >
                              {step >= 4 ? "✓" : "4"}
                            </span>
                            <span>Fulfilled</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                }

                if (isLow) {
                  return (
                    <div
                      key={med.id}
                      className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-red-300 hover:shadow-md transition-all relative overflow-hidden"
                    >
                      <div className="absolute left-0 top-0 bottom-0 w-2 bg-error" />
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pl-2">
                        <div className="flex items-start gap-4">
                          <div className="w-14 h-14 rounded-2xl bg-red-100 text-red-900 flex flex-col items-center justify-center flex-shrink-0 font-bold">
                            <span className="material-symbols-outlined text-2xl">
                              pill
                            </span>
                            <span className="text-[10px] -mt-1">
                              {med.stockCount} left
                            </span>
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-lg font-bold text-primary">
                                {med.name}
                              </h3>
                              <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[10px] font-bold uppercase tracking-wider">
                                Low Supply ({runwayLabel})
                              </span>
                            </div>
                            <p className="text-xs text-on-surface-variant mt-0.5">
                              {med.dosage} • {med.frequency}
                            </p>
                            <p className="text-xs text-on-surface-variant mt-1">
                              {med.instructions ||
                                "Standard refill window active"}
                            </p>
                          </div>
                        </div>

                        <div className="sm:text-right">
                          <span className="text-[11px] text-on-surface-variant block">
                            Refill Quantity
                          </span>
                          <span className="text-sm font-bold text-secondary">
                            30 units
                          </span>
                        </div>
                      </div>

                      <div className="mt-4 pl-2">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-on-surface-variant font-medium">
                            Stock Inventory Level
                          </span>
                          <span className="font-bold text-error">
                            {med.stockCount} / {totalUnits} units ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                          <div
                            className="h-full rounded-full bg-error"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <div className="mt-5 pt-4 border-t border-surface-variant/40 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pl-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-on-surface-variant font-medium">
                            Delivery:
                          </span>
                          <SegmentedTabs
                            value={deliveryPreference}
                            onChange={setDeliveryPreference}
                            containerClassName="bg-surface-container p-0.5 rounded-full"
                            pillClassName="bg-primary shadow-xs"
                            buttonClassName="px-3 py-1 text-xs font-semibold"
                            items={[
                              { id: "courier", label: "Courier (Tomorrow)" },
                              { id: "pickup", label: "Store Pickup" },
                            ]}
                          />
                        </div>

                        <ActionButton
                          type="button"
                          isLoading={requestingId === med.id}
                          loadingLabel="Submitting refill..."
                          onClick={() => void handleRequestRefill(med)}
                          className="px-6 py-2.5 rounded-full text-xs font-bold cursor-pointer flex items-center justify-center gap-2 shadow-sm bg-primary hover:bg-primary-container text-on-primary"
                        >
                          <span className="material-symbols-outlined text-base text-secondary-fixed">
                            local_shipping
                          </span>
                          <span>Request Express Refill</span>
                        </ActionButton>
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={med.id}
                    className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-surface-variant/40 hover:shadow-md transition-all relative overflow-hidden"
                  >
                    <div className="absolute left-0 top-0 bottom-0 w-2 bg-secondary" />
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pl-2">
                      <div className="flex items-start gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-surface-container text-primary flex flex-col items-center justify-center flex-shrink-0 font-bold">
                          <span className="material-symbols-outlined text-2xl">
                            medication
                          </span>
                          <span className="text-[10px] -mt-1">
                            {med.stockCount} left
                          </span>
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-lg font-bold text-primary">
                              {med.name}
                            </h3>
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase ${isShortCourse
                                ? "bg-secondary-fixed/25 text-primary font-bold"
                                : "bg-surface-container text-on-surface-variant"
                                }`}
                            >
                              {runwayLabel}
                            </span>
                          </div>
                          <p className="text-xs text-on-surface-variant mt-0.5">
                            {med.dosage} • {med.frequency} • {med.stockCount} /{" "}
                            {totalUnits} units remaining
                          </p>
                          <p className="text-xs text-secondary font-medium mt-1">
                            {isShortCourse
                              ? "Finite prescription course — auto-refill alerts suppressed"
                              : `Low-stock alert threshold: ${med.lowStockAlert} units`}
                          </p>
                        </div>
                      </div>

                      <div className="sm:text-right flex flex-col items-start sm:items-end gap-2">
                        <span className="text-xs font-bold text-secondary">
                          {isShortCourse ? "Short Course" : "Supply Steady"}
                        </span>
                        <ActionButton
                          type="button"
                          isLoading={requestingId === med.id}
                          loadingLabel="Requesting..."
                          onClick={() => void handleRequestRefill(med)}
                          className="px-4 py-2 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary text-on-surface text-xs font-bold cursor-pointer"
                        >
                          Request Refill
                        </ActionButton>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-surface-variant/40 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-primary-container text-on-primary flex items-center justify-center shadow-sm">
                      <span className="material-symbols-outlined text-2xl">
                        local_pharmacy
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-secondary uppercase tracking-widest block font-bold">
                        Designated Dispensary
                      </span>
                      <h3 className="text-lg font-bold text-primary">
                        Walgreens #4912
                      </h3>
                    </div>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-xs font-bold">
                    Connected
                  </span>
                </div>

                <div className="bg-surface-container-low p-4 rounded-2xl mb-4 border border-surface-variant/30 space-y-2">
                  <div className="flex items-start gap-2 text-xs text-on-surface">
                    <span className="material-symbols-outlined text-secondary text-base">
                      pin_drop
                    </span>
                    <div>
                      <p className="font-semibold">1204 Oak Street, Suite A</p>
                      <p className="text-on-surface-variant">
                        San Francisco, CA 94117
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant pt-2 border-t border-surface-variant/30">
                    <span className="material-symbols-outlined text-base text-secondary">
                      schedule
                    </span>
                    <span>
                      Open Today until 10:00 PM • Drive-thru available
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                    <span className="material-symbols-outlined text-base text-secondary">
                      badge
                    </span>
                    <span>
                      Pharmacist on Duty: Dr. Marcus Vance, PharmD
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <a
                  href="tel:2125550198"
                  className="flex-1 py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs press-scale flex items-center justify-center gap-1.5"
                >
                  <span className="material-symbols-outlined text-base">
                    call
                  </span>
                  <span>(212) 555-0198</span>
                </a>
                <ActionButton
                  type="button"
                  isLoading={isConnectingChat}
                  loadingLabel="Connecting..."
                  onClick={handleLivePharmacist}
                  className="flex-1 py-2.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-base text-secondary-fixed">
                    chat
                  </span>
                  <span>Live Pharmacist</span>
                </ActionButton>
              </div>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-primary-container to-tertiary-container text-on-primary p-6 shadow-md relative overflow-hidden">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-secondary-fixed text-2xl">
                    verified_user
                  </span>
                  <span className="font-bold text-sm tracking-wide text-on-primary">
                    BlueCross BlueShield PPO
                  </span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary-fixed text-[10px] font-bold uppercase">
                  Active Coverage
                </span>
              </div>

              <div className="space-y-2 text-xs text-on-primary-container mb-4">
                <div className="flex justify-between">
                  <span>Member ID</span>
                  <span className="font-mono text-on-primary font-bold">
                    BCBS-8821940
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>RxBIN / PCN</span>
                  <span className="font-mono text-on-primary">
                    004336 / ADV
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>RxGroup</span>
                  <span className="font-mono text-on-primary">RX8821</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-white/10">
                  <span>Tier 1 Generic Copay</span>
                  <span className="font-bold text-secondary-fixed">
                    $0.00 Copay
                  </span>
                </div>
              </div>

              <p className="text-[10px] text-on-primary-container/80">
                100% preventive maintenance prescription coverage applied.
              </p>
            </div>

            <div className="rounded-3xl bg-surface-container-lowest p-6 shadow-sm border border-surface-variant/40">
              <h4 className="text-sm font-bold text-primary mb-3">
                Refill History
              </h4>
              {refillRequests.length === 0 ? (
                <p className="text-xs text-on-surface-variant">
                  No refill requests submitted yet.
                </p>
              ) : (
                <div className="space-y-3">
                  {refillRequests.slice(0, 6).map((req, idx) => (
                    <div
                      key={req.id}
                      className={`flex items-center justify-between text-xs ${idx < Math.min(refillRequests.length, 6) - 1
                        ? "pb-2 border-b border-surface-variant/30"
                        : ""
                        }`}
                    >
                      <div>
                        <p className="font-bold text-on-surface">
                          {req.medication.name} {req.medication.dosage}
                        </p>
                        <p className="text-[10px] text-on-surface-variant">
                          {formatShortDate(req.requestedAt)} • {req.quantity}{" "}
                          units • {req.pharmacy || "Walgreens #4912"}
                        </p>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${req.status === "FULFILLED"
                          ? "bg-secondary-fixed/25 text-primary"
                          : req.status === "CANCELLED"
                            ? "bg-error-container/30 text-error"
                            : "bg-amber-100 text-amber-900"
                          }`}
                      >
                        {req.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}