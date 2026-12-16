"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import AddMedicationModal from "@/components/AddMedicationModal";
import { ActionButton, SegmentedTabs, ToastBanner } from "@/components/MotionUI";
import {
  archiveMedicationCourse,
  deleteMedication,
  getMedications,
  logDose,
} from "@/app/actions/medications";
import {
  SCAN_QUEUE_STORAGE_KEY,
  type ScannedMedicationDraft,
} from "@/lib/scan-types";

type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];

interface MedicationView {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  scheduleTimes: string[];
  schedule: string;
  instructions: string;
  adherence: number | null;
  takenCount: number;
  totalLogs: number;
  supplyCurrent: number;
  supplyTotal: number;
  daysLeftLabel: string;
  isLowRunway: boolean;
  lowStockAlert: number;
  isCritical: boolean;
  category: "Active" | "Low Supply" | "Critical" | "PRN";
  refillStatus: "stable" | "urgent" | "auto";
  icon: string;
  createdAtLabel: string;
  lastTakenLabel: string | null;
  latestRefillLabel: string | null;
}

interface SafetyTipState {
  loading: boolean;
  hasInteraction: boolean;
  summary: string;
  foodTimingTip: string;
}

function parseScheduleTimes(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.map((item) => String(item).trim()).filter(Boolean);
    }
  } catch {
    // Fallback below
  }
  return raw ? [raw] : [];
}

function formatDateLabel(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function formatDateTimeLabel(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function getDailyDoseCount(frequency: string, scheduleTimesCount: number): number | null {
  const lower = frequency.toLowerCase();
  if (lower.includes("prn") || lower.includes("as needed")) return null;
  if (lower.includes("3x") || lower.includes("three") || lower.includes("tds")) return 3;
  if (lower.includes("twice") || lower.includes("2x") || lower.includes("bd")) return 2;
  if (scheduleTimesCount > 1) return scheduleTimesCount;
  return 1;
}

function mapMedication(med: DbMedication): MedicationView {
  const scheduleTimes = parseScheduleTimes(med.scheduleTimes);
  const schedule =
    scheduleTimes.length > 0
      ? `${med.frequency} (${scheduleTimes.join(", ")})`
      : med.frequency;

  const totalLogs = med.doseLogs.length;
  const takenCount = med.doseLogs.filter((d) => d.status === "TAKEN").length;
  const adherence = totalLogs > 0 ? Math.round((takenCount / totalLogs) * 100) : null;

  const isLowSupply = med.stockCount <= med.lowStockAlert;
  const isPrn =
    med.frequency.toLowerCase().includes("prn") ||
    med.frequency.toLowerCase().includes("as needed");

  const dailyDoses = getDailyDoseCount(med.frequency, scheduleTimes.length);
  const estimatedDays =
    dailyDoses && dailyDoses > 0 ? Math.floor(med.stockCount / dailyDoses) : null;

  const daysLeftLabel =
    estimatedDays === null
      ? "PRN supply"
      : estimatedDays <= 0
        ? "Out today"
        : `~${estimatedDays} day${estimatedDays === 1 ? "" : "s"} left`;

  const isLowRunway = estimatedDays !== null && estimatedDays <= 5;

  const category: MedicationView["category"] = isLowSupply
    ? "Low Supply"
    : med.isCritical
      ? "Critical"
      : isPrn
        ? "PRN"
        : "Active";

  const latestRefill = med.refills[0];
  const refillStatus: MedicationView["refillStatus"] = isLowSupply
    ? "urgent"
    : latestRefill?.status === "PENDING"
      ? "auto"
      : "stable";

  const lastTakenLog = med.doseLogs.find((d) => d.status === "TAKEN" && d.takenAt);

  return {
    id: med.id,
    name: med.name,
    dosage: med.dosage,
    frequency: med.frequency,
    scheduleTimes,
    schedule,
    instructions: med.instructions || "Take as directed by your prescribing clinician",
    adherence,
    takenCount,
    totalLogs,
    supplyCurrent: med.stockCount,
    supplyTotal: Math.max(med.stockCount, 30),
    daysLeftLabel,
    isLowRunway,
    lowStockAlert: med.lowStockAlert,
    isCritical: med.isCritical,
    category,
    refillStatus,
    icon: med.isCritical ? "priority_high" : isLowSupply ? "warning" : "pill",
    createdAtLabel: formatDateLabel(med.createdAt),
    lastTakenLabel: lastTakenLog?.takenAt ? formatDateTimeLabel(lastTakenLog.takenAt) : null,
    latestRefillLabel: latestRefill
      ? `${latestRefill.status} • ${latestRefill.quantity} units (${formatDateLabel(latestRefill.requestedAt)})`
      : null,
  };
}

export default function MedicationsPage() {
  const [medications, setMedications] = useState<MedicationView[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "table">("grid");
  const [selectedMed, setSelectedMed] = useState<MedicationView | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const [scanQueue, setScanQueue] = useState<ScannedMedicationDraft[]>([]);
  const [scanIndex, setScanIndex] = useState(0);
  const [scanSummaryText, setScanSummaryText] = useState<string | null>(null);

  const [loggingId, setLoggingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isArchivingId, setIsArchivingId] = useState<string | null>(null);
  const [showArchiveForm, setShowArchiveForm] = useState(false);
  const [archiveCondition, setArchiveCondition] = useState("");
  const [archiveNotes, setArchiveNotes] = useState("");
  const [loggedDoses, setLoggedDoses] = useState<Record<string, boolean>>({});
  const [safetyTips, setSafetyTips] = useState<Record<string, SafetyTipState>>({});
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const loggedTimersRef = useRef<Record<string, number>>({});

  const showToast = useCallback((message: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToastMsg(message);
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
      Object.values(loggedTimersRef.current).forEach((timerId) => {
        window.clearTimeout(timerId);
      });
    };
  }, []);

  const applyMedicationRows = useCallback((rows: DbMedication[]) => {
    const activeRows = rows.filter((r) => (r.status ?? "ACTIVE") !== "COMPLETED");
    setArchivedCount(rows.length - activeRows.length);
    const mapped = activeRows.map(mapMedication);
    setMedications(mapped);
    setSelectedMed((prev) =>
      prev ? (mapped.find((item) => item.id === prev.id) ?? null) : null
    );
  }, []);

  const loadMedications = useCallback(async () => {
    try {
      setLoadError(null);
      const rows = await getMedications();
      applyMedicationRows(rows);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Unable to load medications.");
    } finally {
      setIsLoading(false);
    }
  }, [applyMedicationRows]);

  useEffect(() => {
    void loadMedications();
  }, [loadMedications]);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SCAN_QUEUE_STORAGE_KEY);
      if (!raw) return;
      sessionStorage.removeItem(SCAN_QUEUE_STORAGE_KEY);
      const parsed = JSON.parse(raw) as {
        summary?: string;
        items?: ScannedMedicationDraft[];
      };
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        setScanQueue(parsed.items);
        setScanIndex(0);
        setScanSummaryText(parsed.summary || null);
        setIsAddModalOpen(true);
      }
    } catch {
      // Ignore malformed sessionStorage entry
    }
  }, []);

  useEffect(() => {
    if (!selectedMed) {
      setShowArchiveForm(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedMed(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedMed]);

  const checkMedicationSafety = async (med: MedicationView) => {
    if (safetyTips[med.id]?.loading) return;
    setSafetyTips((prev) => ({
      ...prev,
      [med.id]: {
        loading: true,
        hasInteraction: false,
        summary: "",
        foodTimingTip: "",
      },
    }));

    try {
      const res = await fetch("/api/medications/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          medicationName: med.name,
          dosage: med.dosage,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setSafetyTips((prev) => ({
          ...prev,
          [med.id]: {
            loading: false,
            hasInteraction: Boolean(data.hasInteraction),
            summary: data.summary || "",
            foodTimingTip:
              data.foodTimingTip ||
              `Follow label guidance (${med.instructions}) with a full glass of water.`,
          },
        }));
        return;
      }
    } catch {
      // Fallback below
    }

    setSafetyTips((prev) => ({
      ...prev,
      [med.id]: {
        loading: false,
        hasInteraction: false,
        summary: "",
        foodTimingTip: `Follow label guidance (${med.instructions}) with a full glass of water.`,
      },
    }));
  };

  const activeScanDraft =
    scanIndex < scanQueue.length ? scanQueue[scanIndex] : null;
  const queueBadge = activeScanDraft
    ? `Scan ${scanIndex + 1} of ${scanQueue.length}`
    : null;

  const advanceScanQueue = useCallback(() => {
    const nextIdx = scanIndex + 1;
    if (nextIdx < scanQueue.length) {
      setScanIndex(nextIdx);
      setIsAddModalOpen(true);
    } else {
      setScanQueue([]);
      setScanIndex(0);
      setScanSummaryText(null);
      setIsAddModalOpen(false);
    }
  }, [scanIndex, scanQueue.length]);

  const lowSupplyMeds = medications.filter((m) => m.supplyCurrent <= m.lowStockAlert);
  const urgentMed = lowSupplyMeds[0] ?? null;

  const categories = [
    { label: "All", count: medications.length },
    {
      label: "Active",
      count: medications.filter((m) => m.supplyCurrent > m.lowStockAlert).length,
    },
    { label: "Low Supply", count: lowSupplyMeds.length },
    { label: "Critical", count: medications.filter((m) => m.isCritical).length },
    {
      label: "PRN",
      count: medications.filter(
        (m) =>
          m.frequency.toLowerCase().includes("prn") ||
          m.frequency.toLowerCase().includes("as needed")
      ).length,
    },
  ];

  const filteredMeds = medications.filter((med) => {
    const matchesCategory =
      selectedCategory === "All"
        ? true
        : selectedCategory === "Active"
          ? med.supplyCurrent > med.lowStockAlert
          : selectedCategory === "Low Supply"
            ? med.supplyCurrent <= med.lowStockAlert
            : selectedCategory === "Critical"
              ? med.isCritical
              : med.frequency.toLowerCase().includes("prn") ||
              med.frequency.toLowerCase().includes("as needed");

    const q = searchQuery.toLowerCase();
    const matchesSearch =
      med.name.toLowerCase().includes(q) ||
      med.dosage.toLowerCase().includes(q) ||
      med.instructions.toLowerCase().includes(q);

    return matchesCategory && matchesSearch;
  });

  const handleQuickLog = async (id: string, name: string) => {
    if (loggingId === id) return;
    setLoggingId(id);
    try {
      await logDose({ medicationId: id, status: "TAKEN" });
      await loadMedications();
      setLoggedDoses((prev) => ({ ...prev, [id]: true }));
      showToast(`Dose logged for ${name}`);

      if (loggedTimersRef.current[id] !== undefined) {
        window.clearTimeout(loggedTimersRef.current[id]);
      }
      loggedTimersRef.current[id] = window.setTimeout(() => {
        setLoggedDoses((prev) => ({ ...prev, [id]: false }));
        delete loggedTimersRef.current[id];
      }, 3000);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to log dose");
    } finally {
      setLoggingId(null);
    }
  };

  const handleDeleteMedication = async (id: string, name: string) => {
    if (deletingId === id) return;
    setDeletingId(id);
    try {
      await deleteMedication(id);
      setSelectedMed(null);
      await loadMedications();
      showToast(`Removed ${name} from your cabinet`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete medication");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <AppShell
      title="My Medications"
      subtitle="Digital Medicine Cabinet • Pharmacotherapy Safety Check Active"
    >
      <div className="flex flex-col w-full relative">
        <div className="absolute -top-20 -left-20 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
        <div className="absolute top-1/3 -right-24 w-80 h-80 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none -z-10" />

        <div className="flex flex-col gap-6 mb-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-secondary text-xs uppercase tracking-wider mb-1 font-bold">
                <span className="material-symbols-outlined text-base">
                  medical_services
                </span>
                <span>Digital Medicine Cabinet • Active Regimen</span>
              </div>
              <div className="flex items-baseline gap-3">
                <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
                  My Medications
                </h1>
                <span className="px-3 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold">
                  {medications.length} Active Scripts
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 bg-surface-container-lowest px-4 py-2 rounded-full shadow-sm border border-surface-variant/40">
                <div className="flex items-center gap-1.5 text-secondary">
                  <span className="w-2.5 h-2.5 rounded-full bg-secondary-fixed animate-pulse" />
                  <span className="text-xs font-bold">
                    {lowSupplyMeds.length === 0 ? "Supply Healthy" : "Supply Alert"}
                  </span>
                </div>
                <span className="text-outline-variant">•</span>
                <span className="text-xs text-on-surface-variant">
                  {lowSupplyMeds.length} Low Supply Alert
                  {lowSupplyMeds.length === 1 ? "" : "s"}
                </span>
                {urgentMed && (
                  <button
                    type="button"
                    onClick={() => setSelectedMed(urgentMed)}
                    className="w-6 h-6 rounded-full bg-surface-container flex items-center justify-center hover:bg-surface-container-high transition-colors cursor-pointer"
                    title="View Low Supply Details"
                  >
                    <span className="material-symbols-outlined text-xs text-on-surface-variant">
                      info
                    </span>
                  </button>
                )}
              </div>

              <Link
                href="/history"
                className="px-4 py-2.5 rounded-full bg-surface-container-lowest border border-surface-variant/40 hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1.5 press-scale"
              >
                <span className="material-symbols-outlined text-base text-secondary">
                  history_edu
                </span>
                <span>Past Courses ({archivedCount})</span>
              </Link>

              <button
                type="button"
                onClick={() => {
                  setScanQueue([]);
                  setScanIndex(0);
                  setIsAddModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-full bg-secondary-fixed text-primary hover:bg-secondary-fixed-dim text-xs font-bold shadow-sm flex items-center gap-1.5 press-scale cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add_circle</span>
                <span>Add Medication</span>
              </button>
            </div>
          </div>

          {scanQueue.length > 0 && (
            <div className="bg-secondary-fixed/20 border border-secondary/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-primary">
                  Photo Scan Queue: Adding tablet{" "}
                  {Math.min(scanIndex + 1, scanQueue.length)} of {scanQueue.length} (
                  {activeScanDraft?.name || "Next Medication"})
                </p>
                {scanSummaryText && (
                  <p className="text-[11px] text-on-surface-variant mt-0.5">
                    {scanSummaryText}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(true)}
                  className="px-4 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold cursor-pointer"
                >
                  Open Form
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScanQueue([]);
                    setScanIndex(0);
                    setScanSummaryText(null);
                  }}
                  className="px-3 py-1.5 rounded-full bg-surface-container text-on-surface-variant text-xs font-semibold cursor-pointer"
                >
                  Cancel Queue
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 lg:pb-0">
              {categories.map((cat) => {
                const isActive = selectedCategory === cat.label;
                return (
                  <button
                    key={cat.label}
                    type="button"
                    onClick={() => setSelectedCategory(cat.label)}
                    className={`px-4 py-2 rounded-full text-xs font-bold press-scale whitespace-nowrap cursor-pointer ${isActive
                      ? "bg-primary text-on-primary shadow-sm"
                      : "bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-high border border-surface-variant/40"
                      }`}
                  >
                    {cat.label} ({cat.count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-3">
              <div className="relative flex-1 sm:w-64">
                <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant text-lg">
                  search
                </span>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search medication or dosage..."
                  className="w-full pl-9 pr-4 py-2 rounded-full bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:ring-2 focus:ring-secondary transition-shadow duration-150"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear filter"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface press-scale cursor-pointer"
                  >
                    ×
                  </button>
                )}
              </div>

              <SegmentedTabs
                value={viewMode}
                onChange={setViewMode}
                containerClassName="bg-surface-container-lowest p-1 rounded-full border border-surface-variant/40"
                pillClassName="bg-primary shadow-xs"
                buttonClassName="px-3 py-1.5 text-xs font-semibold"
                items={[
                  { id: "grid", label: "Grid", icon: "grid_view" },
                  { id: "table", label: "Table", icon: "view_list" },
                ]}
              />
            </div>
          </div>
        </div>

        {urgentMed && (
          <div className="w-full bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 sm:p-5 mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-full bg-amber-500/20 text-amber-900 flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined text-xl">warning</span>
              </div>
              <div>
                <p className="text-sm font-bold text-amber-950">
                  Attention Required: {urgentMed.name} {urgentMed.dosage} has{" "}
                  {urgentMed.supplyCurrent} unit
                  {urgentMed.supplyCurrent === 1 ? "" : "s"} remaining ({urgentMed.daysLeftLabel}).
                </p>
                <p className="text-xs text-amber-900/80 mt-0.5">
                  Low-stock threshold is {urgentMed.lowStockAlert} units. Inspect details or plan a refill soon.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedMed(urgentMed)}
              className="px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer whitespace-nowrap bg-amber-600 hover:bg-amber-700 text-white shadow-sm press-scale"
            >
              Inspect Medication
            </button>
          </div>
        )}

        {loadError ? (
          <div className="bg-error-container/30 border border-error/30 rounded-3xl p-8 text-center">
            <p className="text-sm font-bold text-error mb-3">{loadError}</p>
            <button
              type="button"
              onClick={() => {
                setIsLoading(true);
                void loadMedications();
              }}
              className="px-5 py-2 rounded-full bg-primary text-on-primary text-xs font-bold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40 animate-pulse space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-surface-container-high" />
                  <div className="space-y-2 flex-1">
                    <div className="h-3 w-20 bg-surface-container-high rounded" />
                    <div className="h-5 w-36 bg-surface-container-high rounded" />
                  </div>
                </div>
                <div className="h-16 bg-surface-container-low rounded-2xl" />
                <div className="h-2 bg-surface-container rounded-full" />
              </div>
            ))}
          </div>
        ) : filteredMeds.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-3xl p-12 shadow-sm border border-surface-variant/40 text-center">
            <div className="w-14 h-14 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center mx-auto mb-4">
              <span className="material-symbols-outlined text-3xl">medication</span>
            </div>
            <h3 className="text-lg font-bold text-primary mb-1">
              {medications.length === 0
                ? "No active medications in your cabinet"
                : "No matching medications"}
            </h3>
            <p className="text-xs text-on-surface-variant max-w-md mx-auto mb-6">
              {medications.length === 0
                ? "Add a new prescription or check Past Courses to view archived treatments."
                : "Try adjusting your search query or switching category filters."}
            </p>
            {medications.length === 0 ? (
              <button
                type="button"
                onClick={() => setIsAddModalOpen(true)}
                className="px-6 py-2.5 rounded-full bg-secondary-fixed text-primary hover:bg-secondary-fixed-dim text-xs font-bold shadow-sm inline-flex items-center gap-1.5 press-scale cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add_circle</span>
                <span>Add Your First Medication</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("All");
                  setSearchQuery("");
                }}
                className="px-5 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold cursor-pointer"
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : viewMode === "grid" ? (
          <div
            key={`grid-${selectedCategory}`}
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-enter"
          >
            {filteredMeds.map((med) => {
              const isUrgent = med.refillStatus === "urgent";
              const percentRemaining = Math.min(
                100,
                Math.max(0, Math.round((med.supplyCurrent / med.supplyTotal) * 100))
              );
              const isLogged = loggedDoses[med.id];
              const tip = safetyTips[med.id];

              return (
                <div
                  key={med.id}
                  className={`bg-surface-container-lowest rounded-3xl p-6 shadow-sm border transition-all hover:shadow-md flex flex-col justify-between ${isUrgent
                    ? "border-red-300 ring-1 ring-red-200"
                    : "border-surface-variant/40"
                    }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3 mb-4">
                      <div className="flex items-center gap-3">
                        <div
                          className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0 shadow-sm"
                          style={{
                            backgroundColor: isUrgent ? "#fee2e2" : "#59fdc633",
                            color: isUrgent ? "#ba1a1a" : "#006c50",
                          }}
                        >
                          <span className="material-symbols-outlined text-2xl">
                            {med.icon}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold tracking-wider text-secondary">
                            {med.category}
                          </span>
                          <h3 className="text-lg font-bold text-primary leading-tight">
                            {med.name}
                          </h3>
                          <p className="text-xs text-on-surface-variant">{med.dosage}</p>
                        </div>
                      </div>

                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${isUrgent
                          ? "bg-red-100 text-red-800 animate-pulse"
                          : med.refillStatus === "auto"
                            ? "bg-secondary-fixed/30 text-primary"
                            : "bg-surface-container text-on-surface-variant"
                          }`}
                      >
                        {isUrgent
                          ? "Low Supply"
                          : med.refillStatus === "auto"
                            ? "Refill Pending"
                            : "Active"}
                      </span>
                    </div>

                    <div className="space-y-2 mb-4 bg-surface-container-low p-3.5 rounded-2xl border border-surface-variant/30">
                      <div className="flex items-center gap-2 text-xs text-on-surface font-medium">
                        <span className="material-symbols-outlined text-sm text-secondary">
                          schedule
                        </span>
                        <span>{med.schedule}</span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant leading-relaxed pl-5">
                        {med.instructions}
                      </p>
                      {med.isCritical && (
                        <div className="flex items-center gap-1.5 text-[11px] text-amber-800 bg-amber-50 p-2 rounded-xl border border-amber-200 mt-2">
                          <span className="material-symbols-outlined text-xs">warning</span>
                          <span>Critical Medication • Strict Adherence Required</span>
                        </div>
                      )}
                    </div>

                    {tip && !tip.loading && (
                      <div
                        className={`mb-4 p-3 rounded-2xl border text-[11px] leading-relaxed ${tip.hasInteraction
                          ? "bg-amber-50/90 border-amber-300 text-amber-950"
                          : "bg-secondary-fixed/15 border-secondary/30 text-on-surface"
                          }`}
                      >
                        <div className="flex items-center justify-between font-bold mb-1">
                          <span className="flex items-center gap-1 text-primary">
                            <span className="material-symbols-outlined text-sm text-secondary">
                              {tip.hasInteraction ? "health_and_safety" : "spa"}
                            </span>
                            <span>
                              {tip.hasInteraction ? "Interaction Note" : "Food & Timing Tip"}
                            </span>
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setSafetyTips((prev) => {
                                const next = { ...prev };
                                delete next[med.id];
                                return next;
                              })
                            }
                            className="text-[10px] text-on-surface-variant hover:text-on-surface cursor-pointer"
                          >
                            Hide
                          </button>
                        </div>
                        {tip.hasInteraction && tip.summary && (
                          <p className="mb-1 text-amber-950">{tip.summary}</p>
                        )}
                        <p className="text-on-surface-variant">{tip.foodTimingTip}</p>
                      </div>
                    )}

                    <div className="mb-4">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="text-on-surface-variant font-medium">
                          Supply: {med.supplyCurrent} units
                        </span>
                        <span
                          className={`font-bold ${isUrgent || med.isLowRunway ? "text-error" : "text-secondary"
                            }`}
                        >
                          {med.daysLeftLabel} ({percentRemaining}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${isUrgent ? "bg-error" : "bg-secondary"
                            }`}
                          style={{ width: `${percentRemaining}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-surface-variant/30">
                    <ActionButton
                      type="button"
                      isLoading={loggingId === med.id}
                      loadingLabel="Logging..."
                      onClick={() => handleQuickLog(med.id, med.name)}
                      className={`flex-1 py-2.5 rounded-full text-xs font-bold flex items-center justify-center gap-1 cursor-pointer ${isLogged
                        ? "bg-secondary text-on-secondary"
                        : "bg-surface-container hover:bg-surface-container-high text-on-surface"
                        }`}
                    >
                      <span className="material-symbols-outlined text-sm">
                        {isLogged ? "check" : "check_circle"}
                      </span>
                      <span>{isLogged ? "Logged!" : "Log Dose"}</span>
                    </ActionButton>
                    <button
                      type="button"
                      onClick={() => void checkMedicationSafety(med)}
                      disabled={tip?.loading}
                      title="Check food timing & cabinet interactions"
                      className="px-3 py-2.5 rounded-full bg-secondary-fixed/25 hover:bg-secondary-fixed/40 text-primary press-scale text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <span className="material-symbols-outlined text-sm text-secondary">
                        spa
                      </span>
                      <span>{tip?.loading ? "..." : "Food Check"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedMed(med)}
                      className="px-3.5 py-2.5 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary text-on-surface press-scale text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <span>Details</span>
                      <span className="material-symbols-outlined text-xs">
                        chevron_right
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            key={`table-${selectedCategory}`}
            className="bg-surface-container-lowest rounded-3xl overflow-hidden shadow-sm border border-surface-variant/40 animate-enter"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-surface-container-low text-on-surface-variant font-bold uppercase tracking-wider border-b border-surface-variant/40">
                  <tr>
                    <th className="py-4 px-6">Medication</th>
                    <th className="py-4 px-4">Dosage</th>
                    <th className="py-4 px-4">Schedule</th>
                    <th className="py-4 px-4">Supply &amp; Runway</th>
                    <th className="py-4 px-4">Adherence</th>
                    <th className="py-4 px-4">Status</th>
                    <th className="py-4 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-variant/30 text-on-surface">
                  {filteredMeds.map((med) => {
                    const isUrgent = med.refillStatus === "urgent";
                    return (
                      <tr
                        key={med.id}
                        className="hover:bg-surface-container-low transition-colors"
                      >
                        <td className="py-4 px-6 font-bold text-primary flex items-center gap-3">
                          <span className="material-symbols-outlined text-secondary text-lg">
                            {med.icon}
                          </span>
                          <div>
                            <p>{med.name}</p>
                            <p className="text-[10px] text-on-surface-variant font-normal">
                              Added {med.createdAtLabel}
                            </p>
                          </div>
                        </td>
                        <td className="py-4 px-4 text-on-surface-variant">
                          <p className="font-semibold text-on-surface">{med.dosage}</p>
                          <p className="text-[10px]">{med.frequency}</p>
                        </td>
                        <td className="py-4 px-4 max-w-xs truncate">{med.schedule}</td>
                        <td className="py-4 px-4 font-semibold">
                          <span className={isUrgent ? "text-error font-bold" : ""}>
                            {med.supplyCurrent} units ({med.daysLeftLabel})
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary font-bold text-[10px]">
                            {med.adherence !== null ? `${med.adherence}%` : "New"}
                          </span>
                        </td>
                        <td className="py-4 px-4">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${isUrgent
                              ? "bg-red-100 text-red-800"
                              : "bg-surface-container text-on-surface-variant"
                              }`}
                          >
                            {isUrgent ? "Low Supply" : "Active"}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right">
                          <button
                            type="button"
                            onClick={() => setSelectedMed(med)}
                            className="px-3 py-1 rounded-full bg-surface-container hover:bg-primary hover:text-on-primary transition-all text-xs font-semibold cursor-pointer"
                          >
                            View
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {selectedMed && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-primary/40 backdrop-blur-xs animate-backdrop-in"
              onClick={() => setSelectedMed(null)}
            />
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`${selectedMed.name} prescription monograph`}
              className="relative w-full max-w-md bg-surface-container-lowest h-full shadow-2xl flex flex-col justify-between overflow-y-auto z-10 border-l border-surface-variant/40 animate-drawer-in"
            >
              <div>
                <div className="p-6 border-b border-surface-variant/40 flex items-center justify-between bg-surface-container-low">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-primary-container text-secondary-fixed flex items-center justify-center">
                      <span className="material-symbols-outlined text-xl">
                        prescriptions
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] uppercase tracking-wider text-secondary font-bold">
                        Prescription Monograph
                      </span>
                      <h2 className="text-xl font-bold text-primary">
                        {selectedMed.name}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMed(null)}
                    className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant transition-colors cursor-pointer"
                  >
                    ×
                  </button>
                </div>

                <div className="p-6 space-y-6">
                  <div className="grid grid-cols-3 gap-2">
                    <div className="bg-surface-container-low p-3 rounded-2xl text-center">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold block">
                        Dosage
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {selectedMed.dosage}
                      </span>
                    </div>
                    <div className="bg-surface-container-low p-3 rounded-2xl text-center">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold block">
                        Adherence
                      </span>
                      <span className="text-sm font-bold text-secondary">
                        {selectedMed.adherence !== null
                          ? `${selectedMed.adherence}%`
                          : "New"}
                      </span>
                    </div>
                    <div className="bg-surface-container-low p-3 rounded-2xl text-center">
                      <span className="text-[10px] text-on-surface-variant uppercase font-semibold block">
                        Runway
                      </span>
                      <span className="text-sm font-bold text-primary">
                        {selectedMed.daysLeftLabel}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <h4 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-1">
                        Schedule & Frequency
                      </h4>
                      <p className="text-sm font-semibold text-on-surface">
                        {selectedMed.schedule}
                      </p>
                    </div>

                    <div>
                      <h4 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-1">
                        Dosage & Administration
                      </h4>
                      <p className="text-sm text-on-surface">
                        {selectedMed.instructions}
                      </p>
                    </div>

                    <div className="bg-surface-container-low p-4 rounded-2xl border border-surface-variant/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs uppercase font-bold text-primary tracking-wider flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-base text-secondary">
                            spa
                          </span>
                          <span>Food &amp; Cabinet Safety</span>
                        </h4>
                        <button
                          type="button"
                          onClick={() => void checkMedicationSafety(selectedMed)}
                          className="text-[11px] font-bold text-secondary hover:underline cursor-pointer"
                        >
                          {safetyTips[selectedMed.id]?.loading ? "Checking..." : "Run Check"}
                        </button>
                      </div>
                      {safetyTips[selectedMed.id] && !safetyTips[selectedMed.id].loading ? (
                        <div className="text-xs space-y-1">
                          {safetyTips[selectedMed.id].hasInteraction &&
                            safetyTips[selectedMed.id].summary && (
                              <p className="text-amber-900 font-semibold">
                                {safetyTips[selectedMed.id].summary}
                              </p>
                            )}
                          <p className="text-on-surface-variant">
                            {safetyTips[selectedMed.id].foodTimingTip}
                          </p>
                        </div>
                      ) : (
                        <p className="text-xs text-on-surface-variant">
                          Click &ldquo;Run Check&rdquo; to inspect food timing and interactions with other cabinet medications.
                        </p>
                      )}
                    </div>

                    <div>
                      <h4 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-1">
                        Dose History
                      </h4>
                      <p className="text-sm font-semibold text-primary">
                        {selectedMed.takenCount} of {selectedMed.totalLogs} logged doses taken
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        Last taken: {selectedMed.lastTakenLabel ?? "No doses logged yet"}
                      </p>
                    </div>

                    <div>
                      <h4 className="text-xs uppercase font-bold text-on-surface-variant tracking-wider mb-1">
                        Inventory & Refill Status
                      </h4>
                      <p className="text-sm text-on-surface">
                        {selectedMed.supplyCurrent} units remaining • Alert at {selectedMed.lowStockAlert} units
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        Added {selectedMed.createdAtLabel}
                        {selectedMed.latestRefillLabel
                          ? ` • ${selectedMed.latestRefillLabel}`
                          : ""}
                      </p>
                    </div>

                    {selectedMed.isCritical && (
                      <div className="bg-amber-50 border border-amber-300 p-4 rounded-2xl">
                        <div className="flex items-center gap-2 text-amber-900 font-bold text-xs mb-1">
                          <span className="material-symbols-outlined text-sm">warning</span>
                          Critical Medication Flag
                        </div>
                        <p className="text-xs text-amber-950">
                          Marked as critical therapy. Prioritize on-time dosing and timely refills.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-6 border-t border-surface-variant/40 bg-surface-container-low space-y-2">
                <ActionButton
                  type="button"
                  isLoading={loggingId === selectedMed.id}
                  loadingLabel="Logging..."
                  onClick={() => {
                    void handleQuickLog(selectedMed.id, selectedMed.name);
                  }}
                  className="w-full py-3 rounded-full bg-primary text-on-primary font-bold text-xs hover:bg-primary-container cursor-pointer shadow-sm flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-base text-secondary-fixed">
                    check_circle
                  </span>
                  <span>Log Dose for {selectedMed.name}</span>
                </ActionButton>

                {!showArchiveForm ? (
                  <button
                    type="button"
                    onClick={() => setShowArchiveForm(true)}
                    className="w-full py-2.5 rounded-full bg-secondary-fixed/25 hover:bg-secondary-fixed/40 text-primary text-xs font-bold flex items-center justify-center gap-1.5 press-scale cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-base text-secondary">
                      inventory_2
                    </span>
                    <span>Complete &amp; Archive Course (Save to History)</span>
                  </button>
                ) : (
                  <div className="p-3.5 rounded-2xl bg-surface-container-lowest border border-secondary/30 space-y-2.5">
                    <p className="text-xs font-bold text-primary">
                      Archive Course for Future Doctor Reference
                    </p>
                    <input
                      type="text"
                      placeholder="Condition treated (e.g. Skin Rash, Fever)"
                      value={archiveCondition}
                      onChange={(e) => setArchiveCondition(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface"
                    />
                    <input
                      type="text"
                      placeholder="Outcome / Side effects (e.g. Rash cleared, mild drowsiness)"
                      value={archiveNotes}
                      onChange={(e) => setArchiveNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs text-on-surface"
                    />
                    <div className="flex items-center gap-2">
                      <ActionButton
                        type="button"
                        isLoading={isArchivingId === selectedMed.id}
                        loadingLabel="Archiving..."
                        onClick={async () => {
                          setIsArchivingId(selectedMed.id);
                          try {
                            await archiveMedicationCourse({
                              medicationId: selectedMed.id,
                              condition: archiveCondition,
                              outcomeNotes: archiveNotes,
                            });
                            setShowArchiveForm(false);
                            setArchiveCondition("");
                            setArchiveNotes("");
                            setSelectedMed(null);
                            await loadMedications();
                            showToast(
                              `Archived ${selectedMed.name} to Treatment History`
                            );
                          } finally {
                            setIsArchivingId(null);
                          }
                        }}
                        className="flex-1 py-2 rounded-full bg-secondary text-on-secondary text-xs font-bold cursor-pointer"
                      >
                        Save to History
                      </ActionButton>
                      <button
                        type="button"
                        onClick={() => setShowArchiveForm(false)}
                        className="px-3 py-2 rounded-full bg-surface-container text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <ActionButton
                  type="button"
                  isLoading={deletingId === selectedMed.id}
                  loadingLabel="Removing..."
                  onClick={() => {
                    void handleDeleteMedication(selectedMed.id, selectedMed.name);
                  }}
                  className="w-full py-2.5 rounded-full bg-error-container/30 hover:bg-error-container/50 text-error text-xs font-semibold press-scale cursor-pointer"
                >
                  Remove Medication
                </ActionButton>
                <button
                  type="button"
                  onClick={() => setSelectedMed(null)}
                  className="w-full py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold press-scale cursor-pointer"
                >
                  Close Monograph
                </button>
              </div>
            </div>
          </div>
        )}

        <AddMedicationModal
          isOpen={isAddModalOpen}
          initialDraft={activeScanDraft}
          queueBadge={queueBadge}
          onSkipDraft={activeScanDraft ? advanceScanQueue : undefined}
          onClose={() => {
            setIsAddModalOpen(false);
            if (!activeScanDraft) {
              setScanQueue([]);
              setScanIndex(0);
              setScanSummaryText(null);
            }
          }}
          onAdd={(med) => {
            void loadMedications();
            showToast(`Added ${med.name} to your cabinet`);
            if (activeScanDraft) {
              advanceScanQueue();
            }
          }}
        />

        <ToastBanner
          message={toastMsg}
          subtitle="Updated Digital Medicine Cabinet"
          onDismiss={() => setToastMsg(null)}
        />
      </div>
    </AppShell>
  );
}