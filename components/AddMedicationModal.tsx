"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addMedication } from "@/app/actions/medications";
import {
  MEDICATION_CATALOG,
  searchMedicationPresets,
  type MedicationPreset,
} from "@/lib/medication-catalog";
import { ActionButton, Spinner } from "./MotionUI";

interface AddMedicationModalProps {
  isOpen: boolean;
  onClose: () => void;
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
    status: string;
  }) => void;
}

const INITIAL_FORM = {
  name: "",
  dosage: "",
  type: "Tablet",
  frequency: "Once Daily",
  time: "08:30",
  instruction: "After Food",
  prescriber: "",
  category: "General",
  totalPills: 15,
};

export default function AddMedicationModal({
  isOpen,
  onClose,
  onAdd,
}: AddMedicationModalProps) {
  const router = useRouter();
  const [formData, setFormData] = useState(INITIAL_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [suggestions, setSuggestions] = useState<MedicationPreset[]>([]);
  const [isSearchingCatalog, setIsSearchingCatalog] = useState(false);
  const [matchedPresetName, setMatchedPresetName] = useState<string | null>(null);
  const [manuallyEditedFields, setManuallyEditedFields] = useState<
    Partial<Record<"dosage" | "type" | "frequency" | "time" | "instruction" | "totalPills", boolean>>
  >({});

  useEffect(() => {
    setMounted(true);
  }, []);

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

  if (!isOpen || !mounted) return null;

  const applyPreset = (preset: MedicationPreset, overrideName = true) => {
    setFormData((prev) => ({
      ...prev,
      name: overrideName ? preset.name : prev.name,
      dosage: manuallyEditedFields.dosage ? prev.dosage : preset.dosage,
      type: manuallyEditedFields.type ? prev.type : preset.type,
      frequency: manuallyEditedFields.frequency ? prev.frequency : preset.frequency,
      time: manuallyEditedFields.time ? prev.time : preset.defaultTime,
      instruction: manuallyEditedFields.instruction ? prev.instruction : preset.instruction,
      totalPills: manuallyEditedFields.totalPills ? prev.totalPills : preset.totalPills,
    }));
    setMatchedPresetName(`${preset.name} (${preset.dosage})`);
    if (overrideName) {
      setShowSuggestions(false);
    }
  };

  const applyCustomDefault = () => {
    const cleanName = formData.name.trim();
    if (!cleanName) return;
    setFormData((prev) => ({
      ...prev,
      name: cleanName,
      type: manuallyEditedFields.type ? prev.type : "Tablet",
      frequency: manuallyEditedFields.frequency ? prev.frequency : "Once Daily",
      instruction: manuallyEditedFields.instruction ? prev.instruction : "After Food",
      totalPills: manuallyEditedFields.totalPills ? prev.totalPills : 15,
    }));
    setMatchedPresetName(`${cleanName} (Custom Entry)`);
    setShowSuggestions(false);
  };

  const handleNameChange = (value: string) => {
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
      setFormData((prev) => ({
        ...prev,
        name: value,
        dosage: manuallyEditedFields.dosage ? prev.dosage : exactMatch.dosage,
        type: manuallyEditedFields.type ? prev.type : exactMatch.type,
        frequency: manuallyEditedFields.frequency ? prev.frequency : exactMatch.frequency,
        time: manuallyEditedFields.time ? prev.time : exactMatch.defaultTime,
        instruction: manuallyEditedFields.instruction
          ? prev.instruction
          : exactMatch.instruction,
        totalPills: manuallyEditedFields.totalPills
          ? prev.totalPills
          : exactMatch.totalPills,
      }));
      setMatchedPresetName(`${exactMatch.name} (${exactMatch.dosage})`);
    } else if (matchedPresetName) {
      setMatchedPresetName(null);
    }
  };

  const resetFormState = () => {
    setFormData(INITIAL_FORM);
    setMatchedPresetName(null);
    setManuallyEditedFields({});
    setSuggestions([]);
    setShowSuggestions(false);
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
      const instructions = formData.prescriber.trim()
        ? `${formData.instruction} • ${formData.prescriber.trim()}`
        : formData.instruction;

      const created = await addMedication({
        name: formData.name.trim(),
        dosage: formData.dosage.trim(),
        frequency: formData.frequency,
        scheduleTimes: formData.time ? [formData.time] : [],
        instructions,
        stockCount: formData.totalPills,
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
        status: "active",
      });

      resetFormState();
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save medication.");
    } finally {
      setIsSubmitting(false);
    }
  };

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
        className="relative z-10 w-full max-w-lg bg-surface-container-lowest border border-outline-variant/40 rounded-3xl shadow-2xl p-6 sm:p-8 animate-modal-in"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-outline-variant/30 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">medication</span>
            </div>
            <div>
              <h2 id="add-med-modal-title" className="text-xl font-bold text-on-surface">
                Add New Medication
              </h2>
              <p className="text-xs text-on-surface-variant">
                Search any brand or generic medicine to auto-fill dose &amp; supply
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

        {/* Auto-fill confirmation pill */}
        {matchedPresetName && (
          <div className="mb-4 px-3.5 py-2 rounded-2xl bg-secondary-fixed/20 border border-secondary/30 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-primary font-semibold">
              <span className="material-symbols-outlined text-[16px] text-secondary">
                auto_awesome
              </span>
              <span>
                Preset loaded for <strong>{matchedPresetName}</strong> — edit any field if needed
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

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="relative">
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Medication Name *
              </label>
              <input
                type="text"
                required
                autoComplete="off"
                placeholder="e.g. Dolo 650, Ecosprin AV, Telma"
                value={formData.name}
                onFocus={() => formData.name.trim().length >= 2 && setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => handleNameChange(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface transition-shadow duration-150"
              />

              {/* Hybrid Local + Live Medical Formulary + Custom Fallback Dropdown */}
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
                          <span className="text-secondary font-semibold">({preset.dosage})</span>
                        </p>
                        <p className="text-[11px] text-on-surface-variant truncate">
                          {preset.genericName} • {preset.type} • {preset.instruction}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/25 text-primary text-[10px] font-bold shrink-0">
                        {preset.totalPills} {preset.type === "Liquid" ? "ml" : "pills"}
                      </span>
                    </button>
                  ))}

                  {isSearchingCatalog && (
                    <div className="px-3.5 py-2 bg-surface-container-low flex items-center gap-2 text-[11px] text-on-surface-variant border-b border-outline-variant/20">
                      <Spinner className="w-3.5 h-3.5 text-secondary" />
                      <span>Searching live clinical &amp; Indian drug database...</span>
                    </div>
                  )}

                  {/* Zero-failure custom medicine fallback */}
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
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Dosage Strength *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 650 mg"
                value={formData.dosage}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, dosage: true }));
                  setFormData({ ...formData, dosage: e.target.value });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface transition-shadow duration-150"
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
                  setFormData({ ...formData, type: e.target.value });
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
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Frequency
              </label>
              <select
                value={formData.frequency}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, frequency: true }));
                  setFormData({ ...formData, frequency: e.target.value });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
              >
                <option value="Once Daily">Once Daily</option>
                <option value="Twice Daily">Twice Daily</option>
                <option value="3x Daily">3x Daily</option>
                <option value="As Needed (PRN)">As Needed (PRN)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Scheduled Time
              </label>
              <input
                type="time"
                value={formData.time}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, time: true }));
                  setFormData({ ...formData, time: e.target.value });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Meal Relation
              </label>
              <select
                value={formData.instruction}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, instruction: true }));
                  setFormData({ ...formData, instruction: e.target.value });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
              >
                <option value="Before Meals">Before Meals</option>
                <option value="With Food">With Food</option>
                <option value="After Food">After Food</option>
                <option value="Empty Stomach">Empty Stomach</option>
                <option value="Before Bedtime">Before Bedtime</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Initial Bottle Supply (Pills)
              </label>
              <input
                type="number"
                min="1"
                max="360"
                value={formData.totalPills}
                onChange={(e) => {
                  setManuallyEditedFields((prev) => ({ ...prev, totalPills: true }));
                  setFormData({
                    ...formData,
                    totalPills: parseInt(e.target.value, 10) || 15,
                  });
                }}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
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
              onChange={(e) => setFormData({ ...formData, prescriber: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2 rounded-xl"
            >
              {error}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/30 mt-2">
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
              <span className="material-symbols-outlined text-[18px]">add_circle</span>
              <span>Save Medication</span>
            </ActionButton>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}