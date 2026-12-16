"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addMedication } from "@/app/actions/medications";
import {
  MEDICATION_CATALOG,
  searchMedicationPresets,
  type MedicationPreset,
} from "@/lib/medication-catalog";
import type { ScannedMedicationDraft } from "@/lib/scan-types";
import { ActionButton, Spinner } from "./MotionUI";

interface AddMedicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialDraft?: ScannedMedicationDraft | null;
  queueBadge?: string | null;
  onSkipDraft?: () => void;
  onAdd?: (med: {
    id: string;
    name: string;
    dosage: string;
    type: string;
    frequency: string;
    time: string;
    instruction: string;
    prescriber: string;
    category: string;
    totalPills: number;
    remainingPills: number;
    durationDays?: number | null;
    status: string;
  }) => void;
}

interface InteractionCheckResult {
  hasInteraction: boolean;
  severity: "none" | "mild" | "moderate";
  summary: string;
  foodTimingTip: string;
}

const DURATION_OPTIONS = [
  { label: "Ongoing", value: "ongoing" },
  { label: "5 Days", value: "5" },
  { label: "7 Days (1 Wk)", value: "7" },
  { label: "14 Days (2 Wk)", value: "14" },
  { label: "30 Days (1 Mo)", value: "30" },
  { label: "Custom", value: "custom" },
] as const;

const INITIAL_FORM = {
  name: "",
  dosage: "",
  type: "Tablet",
  frequency: "Once Daily",
  time: "08:30",
  instruction: "After Food",
  prescriber: "",
  category: "General",
  durationPreset: "ongoing",
  customDays: "10",
  totalPills: 15,
};

function getDailyMultiplier(frequency: string): number {
  const lower = frequency.toLowerCase();
  if (lower.includes("3x") || lower.includes("three") || lower.includes("tds")) {
    return 3;
  }
  if (lower.includes("twice") || lower.includes("2x") || lower.includes("bd")) {
    return 2;
  }
  return 1;
}

function resolveDurationDays(preset: string, customDays: string): number | null {
  if (preset === "ongoing") return null;
  const parsed = parseInt(preset === "custom" ? customDays : preset, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function getInstantFoodAndInteractionTip(
  medicationName: string,
  instruction: string
): InteractionCheckResult | null {
  const clean = medicationName.trim();
  if (clean.length < 2) return null;
  const lower = clean.toLowerCase();

  if (
    lower.includes("thyronorm") ||
    lower.includes("eltroxin") ||
    lower.includes("levothyroxine")
  ) {
    return {
      hasInteraction: false,
      severity: "none",
      summary: "",
      foodTimingTip:
        "Take on an empty stomach 30–60 minutes before breakfast with plain water; avoid coffee, tea, milk, calcium, or iron supplements within 4 hours.",
    };
  }

  if (
    lower.includes("ibuprofen") ||
    lower.includes("brufen") ||
    lower.includes("combiflam") ||
    lower.includes("diclofenac")
  ) {
    return {
      hasInteraction: true,
      severity: "moderate",
      summary:
        "NSAID painkillers can irritate the stomach lining and may reduce the effect of blood-pressure medications.",
      foodTimingTip:
        "Take with food or immediately after a meal with a full glass of water.",
    };
  }

  if (
    lower.includes("dolo") ||
    lower.includes("paracetamol") ||
    lower.includes("crocin") ||
    lower.includes("calpol")
  ) {
    return {
      hasInteraction: false,
      severity: "none",
      summary: "",
      foodTimingTip:
        "Take with water (with or after food). Avoid combining with other paracetamol products or alcohol.",
    };
  }

  if (
    lower.includes("atorva") ||
    lower.includes("rosuvas") ||
    lower.includes("statin")
  ) {
    return {
      hasInteraction: false,
      severity: "none",
      summary: "",
      foodTimingTip:
        "Take at a consistent time daily (usually evening) with water; avoid grapefruit or grapefruit juice.",
    };
  }

  if (
    lower.includes("augmentin") ||
    lower.includes("amox") ||
    lower.includes("azithral")
  ) {
    return {
      hasInteraction: false,
      severity: "none",
      summary: "",
      foodTimingTip:
        "Take at the start of a meal to improve absorption and prevent mild stomach upset; finish the full prescribed course.",
    };
  }

  const mealGuidanceMap: Record<string, string> = {
    "Empty Stomach":
      "Take on an empty stomach at least 30 minutes before eating with a full glass of plain water.",
    "Before Meals":
      "Take 15–30 minutes before your meal with water for optimal absorption.",
    "With Food":
      "Take alongside your meal to improve absorption and prevent stomach irritation.",
    "After Food":
      "Take right after eating a meal or snack with a full glass of water.",
    "Before Bedtime":
      "Take 30 minutes before sleep with water unless advised otherwise by your doctor.",
  };

  return {
    hasInteraction: false,
    severity: "none",
    summary: "",
    foodTimingTip:
      mealGuidanceMap[instruction] ||
      "Take with a full glass of water at a consistent time each day.",
  };
}

function mapFrequencyToSelect(freq: string): string {
  const lower = freq.toLowerCase();
  if (lower.includes("twice") || lower.includes("2") || lower.includes("bd")) {
    return "Twice Daily";
  }
  if (
    lower.includes("3x") ||
    lower.includes("three") ||
    lower.includes("tds") ||
    lower.includes("8")
  ) {
    return "3x Daily";
  }
  if (lower.includes("prn") || lower.includes("needed")) {
    return "As Needed (PRN)";
  }
  return "Once Daily";
}

function mapInstructionToSelect(inst: string): string {
  const lower = inst.toLowerCase();
  if (lower.includes("before meal") || lower.includes("before breakfast")) {
    return "Before Meals";
  }
  if (lower.includes("with food")) {
    return "With Food";
  }
  if (lower.includes("empty")) {
    return "Empty Stomach";
  }
  if (
    lower.includes("bed") ||
    lower.includes("sleep") ||
    lower.includes("night")
  ) {
    return "Before Bedtime";
  }
  return "After Food";
}

export default function AddMedicationModal({
  isOpen,
  onClose,
  initialDraft = null,
  queueBadge = null,
  onSkipDraft,
  onAdd,
}: AddMedicationModalProps) {
  const router = useRouter();
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [doubtFields, setDoubtFields] = useState<string[]>([]);
  const [doubtNote, setDoubtNote] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<MedicationPreset[]>([]);
  const [isSearchingCatalog, setIsSearchingCatalog] = useState(false);
  const [matchedPresetName, setMatchedPresetName] = useState<string | null>(
    null
  );
  const [manuallyEditedFields, setManuallyEditedFields] = useState<
    Partial<
      Record<
        "dosage" | "type" | "frequency" | "time" | "instruction" | "totalPills",
        boolean
      >
    >
  >({});

  const [apiInteractionResult, setApiInteractionResult] =
    useState<InteractionCheckResult | null>(null);
  const [isCheckingInteraction, setIsCheckingInteraction] = useState(false);

  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    if (initialDraft) {
      const firstTime =
        Array.isArray(initialDraft.scheduleTimes) &&
          initialDraft.scheduleTimes.length > 0
          ? initialDraft.scheduleTimes[0].slice(0, 5)
          : "08:30";
      const mappedFreq = mapFrequencyToSelect(
        initialDraft.frequency || "Once Daily"
      );
      const mappedInst = mapInstructionToSelect(
        initialDraft.instructions || "After Food"
      );

      setFormData({
        name: initialDraft.name || "",
        dosage: initialDraft.dosage || "",
        type: "Tablet",
        frequency: mappedFreq,
        time: /^\d{2}:\d{2}$/.test(firstTime) ? firstTime : "08:30",
        instruction: mappedInst,
        prescriber: "",
        category: "General",
        durationPreset: "ongoing",
        customDays: "10",
        totalPills: Math.max(1, Number(initialDraft.stockCount) || 15),
      });

      const computedDoubts = Array.from(
        new Set([
          ...(initialDraft.uncertainFields ?? []),
          ...(!initialDraft.dosage?.trim() ? ["dosage"] : []),
        ])
      );
      setDoubtFields(computedDoubts);
      setDoubtNote(
        initialDraft.notesForUser ||
        (computedDoubts.length > 0
          ? "Check highlighted fields carefully before saving this tablet."
          : null)
      );
      setMatchedPresetName("AI Photo Scan");
      setManuallyEditedFields({});
      setApiInteractionResult(null);
      setError(null);
    } else {
      setFormData(INITIAL_FORM);
      setDoubtFields([]);
      setDoubtNote(null);
      setMatchedPresetName(null);
      setManuallyEditedFields({});
      setApiInteractionResult(null);
      setError(null);
    }
  }, [isOpen, initialDraft]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) {
        if (showSuggestions) {
          setShowSuggestions(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [isOpen, isSubmitting, showSuggestions, onClose]);

  useEffect(() => {
    const query = formData.name.trim();
    if (query.length < 2) {
      setSuggestions([]);
      setIsSearchingCatalog(false);
      return;
    }

    const localInstant = searchMedicationPresets(query);
    setSuggestions(localInstant);

    const controller = new AbortController();
    setIsSearchingCatalog(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/medications/lookup?q=${encodeURIComponent(query)}`,
          { signal: controller.signal }
        );
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data.results)) {
            setSuggestions(data.results);
          }
        }
      } catch {
        // Keep localInstant results on abort or offline network
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingCatalog(false);
        }
      }
    }, 240);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [formData.name]);

  useEffect(() => {
    if (!isOpen) return;
    const medName = formData.name.trim();
    if (medName.length < 2) {
      setApiInteractionResult(null);
      setIsCheckingInteraction(false);
      return;
    }

    setApiInteractionResult(null);
    const controller = new AbortController();
    setIsCheckingInteraction(true);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/medications/interactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            medicationName: medName,
            dosage: formData.dosage.trim(),
          }),
          signal: controller.signal,
        });
        if (res.ok) {
          const data: InteractionCheckResult = await res.json();
          if (data.summary || data.foodTimingTip) {
            setApiInteractionResult(data);
          }
        }
      } catch {
        // Fallback to instant local guidance
      } finally {
        if (!controller.signal.aborted) {
          setIsCheckingInteraction(false);
        }
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, formData.name, formData.dosage]);

  if (!isOpen || !mounted) return null;

  const activeGuidance =
    apiInteractionResult ||
    getInstantFoodAndInteractionTip(formData.name, formData.instruction);

  const clearDoubt = (field: string) => {
    setDoubtFields((prev) => prev.filter((item) => item !== field));
  };

  const hasDoubt = (field: string) => doubtFields.includes(field);

  const handleDurationChange = (
    nextPreset: string,
    nextCustomDays = formData.customDays
  ) => {
    const days = resolveDurationDays(nextPreset, nextCustomDays);
    setFormData((prev) => {
      const nextPills =
        !manuallyEditedFields.totalPills && days
          ? Math.min(360, Math.max(1, days * getDailyMultiplier(prev.frequency)))
          : prev.totalPills;
      return {
        ...prev,
        durationPreset: nextPreset,
        customDays: nextCustomDays,
        totalPills: nextPills,
      };
    });
  };

  const applyPreset = (preset: MedicationPreset, overrideName = true) => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setFormData((prev) => {
      const days = resolveDurationDays(prev.durationPreset, prev.customDays);
      const nextFreq = manuallyEditedFields.frequency
        ? prev.frequency
        : preset.frequency;
      const autoPills = days
        ? Math.min(360, Math.max(1, days * getDailyMultiplier(nextFreq)))
        : preset.totalPills;

      return {
        ...prev,
        name: overrideName ? preset.name : prev.name,
        dosage: manuallyEditedFields.dosage ? prev.dosage : preset.dosage,
        type: manuallyEditedFields.type ? prev.type : preset.type,
        frequency: nextFreq,
        time: manuallyEditedFields.time ? prev.time : preset.defaultTime,
        instruction: manuallyEditedFields.instruction
          ? prev.instruction
          : preset.instruction,
        totalPills: manuallyEditedFields.totalPills ? prev.totalPills : autoPills,
      };
    });
    setDoubtFields([]);
    setDoubtNote(null);
    setMatchedPresetName(`${preset.name} (${preset.dosage})`);
    if (overrideName) {
      setShowSuggestions(false);
    }
  };

  const applyCustomDefault = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    const cleanName = formData.name.trim();
    if (!cleanName) return;
    setFormData((prev) => ({
      ...prev,
      name: cleanName,
      type: manuallyEditedFields.type ? prev.type : "Tablet",
      frequency: manuallyEditedFields.frequency ? prev.frequency : "Once Daily",
      instruction: manuallyEditedFields.instruction
        ? prev.instruction
        : "After Food",
      totalPills: manuallyEditedFields.totalPills ? prev.totalPills : 15,
    }));
    clearDoubt("name");
    setMatchedPresetName(`${cleanName} (Custom Entry)`);
    setShowSuggestions(false);
  };

  const handleNameChange = (value: string) => {
    clearDoubt("name");
    setFormData((prev) => ({ ...prev, name: value }));
    setShowSuggestions(value.trim().length >= 2);

    const normalized = value.trim().toLowerCase();
    if (!normalized) {
      setMatchedPresetName(null);
      return;
    }

    const exactMatch = MEDICATION_CATALOG.find(
      (item) =>
        item.name.toLowerCase() === normalized ||
        (item.aliases ?? []).some((alias) => alias.toLowerCase() === normalized)
    );

    if (exactMatch) {
      setFormData((prev) => {
        const days = resolveDurationDays(prev.durationPreset, prev.customDays);
        const nextFreq = manuallyEditedFields.frequency
          ? prev.frequency
          : exactMatch.frequency;
        const autoPills = days
          ? Math.min(360, Math.max(1, days * getDailyMultiplier(nextFreq)))
          : exactMatch.totalPills;

        return {
          ...prev,
          name: value,
          dosage: manuallyEditedFields.dosage ? prev.dosage : exactMatch.dosage,
          type: manuallyEditedFields.type ? prev.type : exactMatch.type,
          frequency: nextFreq,
          time: manuallyEditedFields.time ? prev.time : exactMatch.defaultTime,
          instruction: manuallyEditedFields.instruction
            ? prev.instruction
            : exactMatch.instruction,
          totalPills: manuallyEditedFields.totalPills
            ? prev.totalPills
            : autoPills,
        };
      });
      setMatchedPresetName(`${exactMatch.name} (${exactMatch.dosage})`);
    } else if (matchedPresetName) {
      setMatchedPresetName(null);
    }
  };

  const resetFormState = () => {
    setFormData(INITIAL_FORM);
    setDoubtFields([]);
    setDoubtNote(null);
    setMatchedPresetName(null);
    setManuallyEditedFields({});
    setSuggestions([]);
    setShowSuggestions(false);
    setApiInteractionResult(null);
    setError(null);
  };

  const handleClose = () => {
    if (isSubmitting) return;
    resetFormState();
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim() || !formData.dosage.trim() || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);

    try {
      const durationDays = resolveDurationDays(
        formData.durationPreset,
        formData.customDays
      );

      const extraNote =
        initialDraft?.instructions &&
          !initialDraft.instructions
            .toLowerCase()
            .includes(formData.instruction.toLowerCase())
          ? `${formData.instruction} • ${initialDraft.instructions}`
          : formData.instruction;

      const instructions = formData.prescriber.trim()
        ? `${extraNote} • ${formData.prescriber.trim()}`
        : extraNote;

      const created = await addMedication({
        name: formData.name.trim(),
        dosage: formData.dosage.trim(),
        frequency: formData.frequency,
        scheduleTimes: formData.time ? [formData.time] : [],
        instructions,
        stockCount: formData.totalPills,
        durationDays,
      });

      onAdd?.({
        id: created.id,
        name: created.name,
        dosage: created.dosage,
        type: formData.type,
        frequency: created.frequency,
        time: formData.time,
        instruction: created.instructions ?? formData.instruction,
        prescriber: formData.prescriber.trim(),
        category: formData.category,
        totalPills: created.stockCount,
        remainingPills: created.stockCount,
        durationDays,
        status: "active",
      });

      resetFormState();
      router.refresh();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save medication."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const resolvedDuration = resolveDurationDays(
    formData.durationPreset,
    formData.customDays
  );

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      <div
        onClick={handleClose}
        className="fixed inset-0 bg-[#041e1d]/60 backdrop-blur-sm animate-backdrop-in"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-med-modal-title"
        className="relative z-10 w-full max-w-lg max-h-[92vh] overflow-y-auto bg-surface-container-lowest border border-outline-variant/40 rounded-3xl shadow-2xl p-6 sm:p-8 animate-modal-in"
      >
        <div className="flex items-center justify-between pb-4 border-b border-outline-variant/30 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">
                medication
              </span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2
                  id="add-med-modal-title"
                  className="text-xl font-bold text-on-surface"
                >
                  Add New Medication
                </h2>
                {queueBadge && (
                  <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/30 text-primary text-[11px] font-bold">
                    {queueBadge}
                  </span>
                )}
              </div>
              <p className="text-xs text-on-surface-variant">
                {initialDraft
                  ? "Auto-filled from photo scan — verify any flagged field and save"
                  : "Search any brand or generic medicine to auto-fill dose & supply"}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant press-scale cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {doubtFields.length > 0 && (
          <div className="mb-4 px-3.5 py-2.5 rounded-2xl bg-amber-50 border border-amber-300 text-xs text-amber-950">
            <p className="font-bold flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-amber-700">
                help
              </span>
              <span>
                Please verify {doubtFields.length} doubtful field
                {doubtFields.length === 1 ? "" : "s"} manually:
              </span>
            </p>
            {doubtNote && (
              <p className="text-[11px] text-amber-900 mt-0.5">{doubtNote}</p>
            )}
          </div>
        )}

        {matchedPresetName && doubtFields.length === 0 && (
          <div className="mb-4 px-3.5 py-2 rounded-2xl bg-secondary-fixed/20 border border-secondary/30 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-primary font-semibold">
              <span className="material-symbols-outlined text-[16px] text-secondary">
                auto_awesome
              </span>
              <span>
                Auto-filled from <strong>{matchedPresetName}</strong> — edit any
                field if needed
              </span>
            </div>
            <button
              type="button"
              onClick={resetFormState}
              className="text-[11px] font-bold text-secondary hover:underline shrink-0 cursor-pointer"
            >
              Reset
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Medication Name *
                </label>
                {hasDoubt("name") && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    Verify name
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                autoComplete="off"
                placeholder="e.g. Dolo 650, Ecosprin AV, Telma"
                value={formData.name}
                onFocus={() =>
                  formData.name.trim().length >= 2 && setShowSuggestions(true)
                }
                onBlur={() => {
                  blurTimerRef.current = window.setTimeout(() => {
                    setShowSuggestions(false);
                    blurTimerRef.current = null;
                  }, 180);
                }}
                onChange={(e) => handleNameChange(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface transition-shadow duration-150 ${hasDoubt("name")
                  ? "border-amber-400 bg-amber-50/40"
                  : "border-outline-variant/40"
                  }`}
              />

              {showSuggestions && formData.name.trim().length >= 2 && (
                <div className="absolute left-0 right-0 sm:w-[380px] top-full mt-1.5 z-30 rounded-2xl bg-surface-container-lowest border border-outline-variant/50 shadow-xl overflow-hidden max-h-72 overflow-y-auto">
                  {suggestions.map((preset, index) => (
                    <button
                      key={`${preset.name}-${preset.dosage}-${index}`}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setManuallyEditedFields({});
                        applyPreset(preset, true);
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-surface-container-low flex items-center justify-between gap-2 border-b border-outline-variant/20 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-on-surface truncate">
                          {preset.name}{" "}
                          <span className="text-secondary font-semibold">
                            ({preset.dosage})
                          </span>
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {preset.genericName} • {preset.type} •{" "}
                          {preset.instruction}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-[10px] font-bold shrink-0">
                        {preset.totalPills}{" "}
                        {preset.type === "Liquid" ? "ml" : "pills"}
                      </span>
                    </button>
                  ))}

                  {isSearchingCatalog && (
                    <div className="px-3.5 py-2 bg-surface-container-low flex items-center gap-2 text-[11px] text-on-surface-variant border-b border-outline-variant/20">
                      <Spinner className="w-3.5 h-3.5 text-secondary" />
                      <span>
                        Searching live clinical &amp; Indian drug database...
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyCustomDefault();
                    }}
                    className="w-full px-3.5 py-2.5 text-left bg-surface-container-low/60 hover:bg-surface-container flex items-center justify-between gap-2 text-xs text-primary font-semibold cursor-pointer"
                  >
                    <span className="truncate">
                      + Use &ldquo;{formData.name.trim()}&rdquo; as custom tablet
                    </span>
                    <span className="text-[10px] text-secondary font-bold shrink-0">
                      15 pills default
                    </span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Dosage Strength *
                </label>
                {hasDoubt("dosage") && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                    Enter / Verify
                  </span>
                )}
              </div>
              <input
                type="text"
                required
                placeholder="e.g. 650 mg or 1mg/500mg"
                value={formData.dosage}
                onChange={(e) => {
                  clearDoubt("dosage");
                  setManuallyEditedFields((prev) => ({
                    ...prev,
                    dosage: true,
                  }));
                  setFormData((prev) => ({ ...prev, dosage: e.target.value }));
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface transition-shadow duration-150 ${hasDoubt("dosage")
                  ? "border-amber-400 bg-amber-50/40"
                  : "border-outline-variant/40"
                  }`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Form
              </label>
              <select
                value={formData.type}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, type: true }));
                  setFormData((prev) => ({ ...prev, type: e.target.value }));
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
              >
                <option value="Tablet">Tablet</option>
                <option value="Capsule">Capsule</option>
                <option value="Liquid">Liquid</option>
                <option value="Softgel">Softgel</option>
                <option value="Injection">Injection</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Frequency
                </label>
                {hasDoubt("frequency") && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                    Check
                  </span>
                )}
              </div>
              <select
                value={formData.frequency}
                onChange={(e) => {
                  clearDoubt("frequency");
                  const nextFreq = e.target.value;
                  setManuallyEditedFields((prev) => ({
                    ...prev,
                    frequency: true,
                  }));
                  setFormData((prev) => {
                    const days = resolveDurationDays(
                      prev.durationPreset,
                      prev.customDays
                    );
                    const nextPills =
                      !manuallyEditedFields.totalPills && days
                        ? Math.min(
                          360,
                          Math.max(1, days * getDailyMultiplier(nextFreq))
                        )
                        : prev.totalPills;
                    return {
                      ...prev,
                      frequency: nextFreq,
                      totalPills: nextPills,
                    };
                  });
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface ${hasDoubt("frequency")
                  ? "border-amber-400"
                  : "border-outline-variant/40"
                  }`}
              >
                <option value="Once Daily">Once Daily</option>
                <option value="Twice Daily">Twice Daily</option>
                <option value="3x Daily">3x Daily</option>
                <option value="As Needed (PRN)">As Needed (PRN)</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Scheduled Time
                </label>
                {hasDoubt("scheduleTimes") && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                    Check
                  </span>
                )}
              </div>
              <input
                type="time"
                value={formData.time}
                onChange={(e) => {
                  clearDoubt("scheduleTimes");
                  setManuallyEditedFields((prev) => ({ ...prev, time: true }));
                  setFormData((prev) => ({ ...prev, time: e.target.value }));
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface ${hasDoubt("scheduleTimes")
                  ? "border-amber-400"
                  : "border-outline-variant/40"
                  }`}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                Course Duration
              </label>
              <span className="text-[11px] font-medium text-secondary">
                {resolvedDuration
                  ? `${resolvedDuration}-day course (${resolvedDuration * getDailyMultiplier(formData.frequency)
                  } total doses)`
                  : "Continuous / Chronic regimen"}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {DURATION_OPTIONS.map((opt) => {
                const active = formData.durationPreset === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleDurationChange(opt.value)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${active
                      ? "bg-primary text-white shadow-xs"
                      : "bg-surface-container-low hover:bg-surface-container text-on-surface-variant border border-outline-variant/30"
                      }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {formData.durationPreset === "custom" && (
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={formData.customDays}
                  onChange={(e) =>
                    handleDurationChange("custom", e.target.value)
                  }
                  className="w-24 px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/40 text-xs font-semibold text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary/40"
                />
                <span className="text-xs text-on-surface-variant">
                  days prescribed
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Meal Relation
                </label>
                {hasDoubt("instructions") && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                    Check
                  </span>
                )}
              </div>
              <select
                value={formData.instruction}
                onChange={(e) => {
                  clearDoubt("instructions");
                  setManuallyEditedFields((prev) => ({
                    ...prev,
                    instruction: true,
                  }));
                  setFormData((prev) => ({
                    ...prev,
                    instruction: e.target.value,
                  }));
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface ${hasDoubt("instructions")
                  ? "border-amber-400"
                  : "border-outline-variant/40"
                  }`}
              >
                <option value="Before Meals">Before Meals</option>
                <option value="With Food">With Food</option>
                <option value="After Food">After Food</option>
                <option value="Empty Stomach">Empty Stomach</option>
                <option value="Before Bedtime">Before Bedtime</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider">
                  Initial Bottle Supply (Pills)
                </label>
                {hasDoubt("stockCount") && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900">
                    Check
                  </span>
                )}
              </div>
              <input
                type="number"
                min="1"
                max="360"
                value={formData.totalPills}
                onChange={(e) => {
                  clearDoubt("stockCount");
                  setManuallyEditedFields((prev) => ({
                    ...prev,
                    totalPills: true,
                  }));
                  setFormData((prev) => ({
                    ...prev,
                    totalPills: parseInt(e.target.value, 10) || 15,
                  }));
                }}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface ${hasDoubt("stockCount")
                  ? "border-amber-400"
                  : "border-outline-variant/40"
                  }`}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
              Prescribing Physician
            </label>
            <input
              type="text"
              placeholder="e.g. Dr. Elena Rostova"
              value={formData.prescriber}
              onChange={(e) =>
                setFormData((prev) => ({ ...prev, prescriber: e.target.value }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
            />
          </div>

          {activeGuidance && (
            <div
              className={`px-3.5 py-3 rounded-2xl border text-xs space-y-1.5 ${activeGuidance.hasInteraction
                ? "bg-amber-50/80 border-amber-300/80 text-amber-950"
                : "bg-surface-container-low border-outline-variant/40 text-on-surface"
                }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold">
                  <span
                    className={`material-symbols-outlined text-[16px] ${activeGuidance.hasInteraction
                      ? "text-amber-700"
                      : "text-secondary"
                      }`}
                  >
                    {activeGuidance.hasInteraction
                      ? "health_and_safety"
                      : "spa"}
                  </span>
                  <span>
                    {activeGuidance.hasInteraction
                      ? "Cabinet Interaction Note"
                      : "Self-Care & Food Timing Tip"}
                  </span>
                </div>
                {isCheckingInteraction && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-on-surface-variant">
                    <Spinner className="w-3 h-3 text-secondary" />
                    <span>Checking cabinet...</span>
                  </span>
                )}
              </div>

              {activeGuidance.hasInteraction && activeGuidance.summary && (
                <p className="text-[11px] leading-relaxed text-amber-950">
                  {activeGuidance.summary}
                </p>
              )}

              {activeGuidance.foodTimingTip && (
                <p className="text-[11px] leading-relaxed text-on-surface-variant">
                  <strong className="text-on-surface font-semibold">
                    Food &amp; Timing:
                  </strong>{" "}
                  {activeGuidance.foodTimingTip}
                </p>
              )}
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2 rounded-xl"
            >
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-outline-variant/30 mt-2">
            <div>
              {onSkipDraft && (
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={onSkipDraft}
                  className="px-4 py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant text-xs font-semibold cursor-pointer"
                >
                  Skip This Tablet
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleClose}
                className="px-5 py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold press-scale cursor-pointer"
              >
                Cancel
              </button>
              <ActionButton
                type="submit"
                isLoading={isSubmitting}
                loadingLabel="Saving..."
                className="px-6 py-2.5 rounded-full bg-secondary-fixed text-primary hover:bg-secondary-fixed-dim font-bold shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">
                  add_circle
                </span>
                <span>{onSkipDraft ? "Save & Next" : "Save Medication"}</span>
              </ActionButton>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}