"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/MotionUI";

export default function DoctorLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError("");
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          rememberMe,
          portal: "DOCTOR",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Clinician login failed.");
        setIsLoading(false);
        return;
      }
      router.push("/doctor/dashboard");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setIsLoading(false);
    }
  };

  const fillDemoClinician = () => {
    setEmail("ananya.menon@tabura.health");
    setPassword("Doctor@123");
    setError("");
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col lg:flex-row">
      {/* LEFT COLUMN: Clinician Portal Hero */}
      <div className="w-full lg:w-1/2 bg-gradient-to-br from-primary-container via-[#082827] to-primary p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden text-on-primary">
        <div className="absolute top-1/4 -left-20 w-80 h-80 rounded-full bg-secondary-fixed/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-10 right-10 w-96 h-96 rounded-full bg-secondary/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-surface-container-lowest flex items-center justify-center shadow-md">
              <span className="material-symbols-outlined text-secondary text-2xl">
                medical_services
              </span>
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight block text-on-primary">
                Tabura
              </span>
              <span className="text-[10px] text-secondary-fixed font-bold tracking-widest uppercase block">
                Clinician Portal
              </span>
            </div>
          </div>
          <span className="px-3 py-1 rounded-full bg-white/10 border border-white/10 text-[11px] font-mono text-secondary-fixed">
            v2.4
          </span>
        </div>

        <div className="relative z-10 my-12 max-w-lg">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 text-secondary-fixed text-xs font-semibold backdrop-blur-md mb-6 border border-white/10">
            <span className="w-2 h-2 rounded-full bg-secondary-fixed animate-pulse" />
            Express Tele-Triage &amp; Regimen Safety
          </span>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-on-primary tracking-tight leading-tight mb-4">
            Focused 5–10 minute clinical consultations.
          </h1>
          <p className="text-sm sm:text-base text-on-primary-container leading-relaxed mb-8">
            Review auto-attached patient medication snapshots, resolve Smart
            Conflict &amp; Spacing Guard alerts, and join encrypted Jitsi Meet
            sessions in one click.
          </p>

          <div className="space-y-3.5">
            <div className="bg-white/10 backdrop-blur-md border border-white/10 rounded-2xl p-4 flex items-center justify-between shadow-lg">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-secondary-fixed/25 text-secondary-fixed flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">
                    fact_check
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-on-primary">
                    Auto-Attached Medication Snapshot
                  </h4>
                  <p className="text-[11px] text-on-primary-container">
                    7-day adherence &amp; active scripts pre-loaded
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary-fixed text-[10px] font-bold">
                Synced
              </span>
            </div>

            <div className="bg-white/15 backdrop-blur-md border border-secondary-fixed/30 rounded-2xl p-4 flex items-center justify-between shadow-lg">
              <div className="flex items-center gap-3.5">
                <div className="w-10 h-10 rounded-full bg-secondary-fixed text-primary flex items-center justify-center">
                  <span className="material-symbols-outlined text-lg">
                    videocam
                  </span>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-on-primary">
                    Split-Screen Jitsi Meet Room
                  </h4>
                  <p className="text-[11px] text-secondary-fixed font-semibold">
                    Live video + clinical notes drawer
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed text-primary text-[10px] font-bold">
                Ready
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-on-primary-container/80 pt-6 border-t border-white/10">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary-fixed text-base">
              lock
            </span>
            <span>Role-Verified Clinician Session</span>
          </div>
          <Link
            href="/login"
            className="text-secondary-fixed hover:underline font-semibold"
          >
            Patient Portal →
          </Link>
        </div>
      </div>

      {/* RIGHT COLUMN: Clean Clinician Login Form */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="w-full max-w-md bg-surface-container-lowest border border-outline-variant/40 rounded-3xl p-8 sm:p-10 shadow-sm">
          <div className="mb-8">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-bold uppercase tracking-wider mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Clinician Access
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-primary tracking-tight">
              Doctor Portal Sign In
            </h2>
            <p className="text-sm text-on-surface-variant mt-1.5">
              Sign in with your clinician credentials to open your queue and
              live video room.
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-2xl bg-error-container/60 border border-error/30 text-on-error-container text-xs font-medium flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">
                error
              </span>
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="doctor-email"
                className="block text-xs font-bold text-primary mb-1.5"
              >
                Clinician Email
              </label>
              <input
                id="doctor-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ananya.menon@tabura.health"
                className="w-full px-4 py-3 rounded-xl bg-surface border border-outline-variant/60 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/20"
              />
            </div>

            <div>
              <label
                htmlFor="doctor-password"
                className="block text-xs font-bold text-primary mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="doctor-password"
                  type={showPassword ? "text" : "password"}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full px-4 py-3 pr-11 rounded-xl bg-surface border border-outline-variant/60 text-sm text-on-surface placeholder:text-outline focus:outline-none focus:border-secondary focus:ring-2 focus:ring-secondary/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface cursor-pointer"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  <span className="material-symbols-outlined text-[20px]">
                    {showPassword ? "visibility_off" : "visibility"}
                  </span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded text-secondary border-outline-variant focus:ring-secondary"
                />
                <span>Keep me signed in</span>
              </label>
              <button
                type="button"
                onClick={fillDemoClinician}
                className="text-xs font-semibold text-secondary hover:underline cursor-pointer"
              >
                Use Demo Clinician
              </button>
            </div>

            <ActionButton
              type="submit"
              disabled={isLoading}
              className="w-full py-3.5 rounded-full bg-secondary text-on-secondary font-bold text-sm hover:bg-primary transition-colors shadow-sm mt-2 cursor-pointer"
            >
              {isLoading ? "Signing in..." : "Enter Clinician Portal"}
            </ActionButton>
          </form>

          <div className="mt-6 pt-5 border-t border-outline-variant/30 flex items-center justify-between text-xs text-on-surface-variant">
            <span>Demo: ananya.menon@tabura.health</span>
            <Link
              href="/login"
              className="font-semibold text-primary hover:text-secondary"
            >
              Patient Login
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
