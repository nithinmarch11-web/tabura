"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { addMedication } from "@/app/actions/medications";
import { ActionButton } from "./MotionUI";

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
  type: "Capsule",
  frequency: "Once Daily",
  time: "08:00",
  instruction: "With Food",
  prescriber: "",
  category: "General",
  totalPills: 30,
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

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isSubmitting) onClose();
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen || !mounted) return null;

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

      setFormData(INITIAL_FORM);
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
        onClick={() => !isSubmitting && onClose()}
        className="fixed inset-0 bg-[#041e1d]/60 backdrop-blur-sm animate-backdrop-in"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-med-modal-title"
        className="relative z-10 w-full max-w-lg bg-surface-container-lowest border border-outline-variant/40 rounded-3xl shadow-2xl p-6 sm:p-8 animate-modal-in"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between pb-4 border-b border-outline-variant/30 mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-secondary-fixed/20 text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-[22px]">medication</span>
            </div>
            <div>
              <h2 id="add-med-modal-title" className="text-xl font-bold text-on-surface">
                Add New Medication
              </h2>
              <p className="text-xs text-on-surface-variant">
                Configure dosage regimen and reminder schedules
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full bg-surface-container hover:bg-surface-container-high flex items-center justify-center text-on-surface-variant press-scale cursor-pointer"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Medication Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Lisinopril"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-outline-variant/40 focus:outline-none focus:ring-2 focus:ring-secondary/40 text-on-surface transition-shadow duration-150"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-on-surface-variant uppercase tracking-wider mb-1.5">
                Dosage Strength *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. 10 mg"
                value={formData.dosage}
                onChange={(e) => setFormData({ ...formData, dosage: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, frequency: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, time: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, instruction: e.target.value })}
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
                onChange={(e) => setFormData({ ...formData, totalPills: parseInt(e.target.value, 10) || 30 })}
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
            <p role="alert" className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2 rounded-xl">
              {error}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-outline-variant/30 mt-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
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