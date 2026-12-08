"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import AppShell from "@/components/AppShell";
import { ToastBanner } from "@/components/MotionUI";
import { getMedications } from "@/app/actions/medications";
import {
  SCAN_QUEUE_STORAGE_KEY,
  type ScannedMedicationDraft,
} from "@/lib/scan-types";

type DbMedication = Awaited<ReturnType<typeof getMedications>>[number];

export default function AssistantPage() {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeMeds, setActiveMeds] = useState<DbMedication[]>([]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [scanSummary, setScanSummary] = useState<string | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  useEffect(() => {
    getMedications()
      .then((rows) => {
        setActiveMeds(rows.filter((r) => (r.status ?? "ACTIVE") !== "COMPLETED"));
      })
      .catch(() => {
        // Ignore if session not ready yet
      });
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    setSelectedFileName(file.name);
    setScanError(null);
    setScanSummary(null);
    setIsScanning(true);

    try {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/assistant/scan", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to scan image.");
      }

      const detected: ScannedMedicationDraft[] = Array.isArray(data.medications)
        ? data.medications
        : [];

      if (detected.length === 0) {
        setScanSummary(
          data.summary || "No clear tablet or prescription text was detected."
        );
        setScanError(
          "Could not read medication details clearly. Try a sharper, well-lit photo or add manually in My Medications."
        );
        return;
      }

      sessionStorage.setItem(
        SCAN_QUEUE_STORAGE_KEY,
        JSON.stringify({
          summary: data.summary || `Detected ${detected.length} medication(s).`,
          items: detected,
        })
      );

      showToast(
        `Detected ${detected.length} medication${detected.length === 1 ? "" : "s"} — opening My Medications...`
      );
      router.push("/medications?fromScan=1");
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "Failed to scan image.");
    } finally {
      setIsScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <AppShell
      title="AI Photo & Prescription Scanner"
      subtitle="Scan 1 or Multiple Tablets • Auto-Fill Into My Medications One by One"
    >
      <div className="flex flex-col w-full gap-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-secondary text-xs uppercase tracking-wider mb-1 font-bold">
              <span className="material-symbols-outlined text-base">photo_camera</span>
              <span>Direct Handoff to My Medications</span>
            </div>
            <h1 className="text-3xl font-extrabold text-primary tracking-tight">
              AI Tablet &amp; Prescription Scanner
            </h1>
            <p className="text-xs text-on-surface-variant mt-1">
              Click or upload a photo containing one or multiple tablets. You will be taken straight to{" "}
              <strong>My Medications</strong> to review and add each tablet one by one.
            </p>
          </div>

          <Link
            href="/medications"
            className="px-4 py-2.5 rounded-full bg-surface-container-lowest border border-surface-variant/40 hover:bg-surface-container-high text-on-surface text-xs font-bold flex items-center gap-1.5 press-scale self-start sm:self-auto"
          >
            <span className="material-symbols-outlined text-base text-secondary">
              medication
            </span>
            <span>Active Cabinet ({activeMeds.length})</span>
          </Link>
        </div>

        <div className="bg-surface-container-lowest rounded-3xl p-6 border border-surface-variant/40 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-secondary-fixed/25 text-secondary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-2xl">
                  document_scanner
                </span>
              </div>
              <div>
                <h2 className="text-base font-bold text-primary">
                  Click or Upload Photo of Tablet Strip / Prescription
                </h2>
                <p className="text-xs text-on-surface-variant mt-1 max-w-xl">
                  If the image shows 2 or 3 tablets/medications, each one is added sequentially in the Add Medication form—with manual edit prompts on any doubtful field.
                </p>
                {selectedFileName && (
                  <p className="text-[11px] font-semibold text-secondary mt-1.5">
                    Selected: {selectedFileName}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isScanning}
                onClick={() => fileInputRef.current?.click()}
                className="px-6 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container text-xs font-bold shadow-sm flex items-center gap-2 press-scale cursor-pointer disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-base text-secondary-fixed">
                  add_a_photo
                </span>
                <span>
                  {isScanning ? "Scanning & Redirecting..." : "Take / Upload Photo"}
                </span>
              </button>
            </div>
          </div>

          {previewUrl && (
            <div className="mt-5 pt-5 border-t border-surface-variant/30 flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <img
                src={previewUrl}
                alt="Uploaded tablet or prescription preview"
                className="w-32 h-24 object-cover rounded-2xl border border-surface-variant/40 bg-surface-container-low shrink-0"
              />
              <div className="space-y-1 text-xs">
                <p className="font-bold text-primary">
                  {isScanning
                    ? "Scanning image and preparing one-by-one medication entry..."
                    : scanSummary}
                </p>
                {scanError && <p className="text-error font-semibold">{scanError}</p>}
              </div>
            </div>
          )}
        </div>

        <ToastBanner
          message={toastMsg}
          subtitle="Redirecting to My Medications"
          onDismiss={() => setToastMsg(null)}
        />
      </div>
    </AppShell>
  );
}