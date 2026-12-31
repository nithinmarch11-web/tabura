"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ActionButton } from "@/components/MotionUI";

type SignupRole = "PATIENT" | "DOCTOR";

export default function SignUpPage() {
  const router = useRouter();
  const [role, setRole] = useState<SignupRole>("PATIENT");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [specialty, setSpecialty] = useState("General Medicine");
  const [clinicianCode, setClinicianCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");

  const isDoctor = role === "DOCTOR";

  const handleRoleSwitch = (nextRole: SignupRole) => {
    setRole(nextRole);
    setError("");
    setInfoNotice("");
    setTermsError(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    if (!agreeTerms) {
      setTermsError(true);
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (isDoctor && (!specialty.trim() || !clinicianCode.trim())) {
      setError("Please enter both your specialty and clinician code.");
      return;
    }

    setTermsError(false);
    setError("");
    setInfoNotice("");
    setIsLoading(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: fullName,
          email,
          password,
          role,
          specialty: isDoctor ? specialty : undefined,
          clinicianCode: isDoctor ? clinicianCode : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Signup failed.");
        setIsLoading(false);
        return;
      }

      if (data.role === "DOCTOR") {
        router.push("/doctor/dashboard");
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col lg:flex-row">
      {/* LEFT COLUMN: Brand Story & Features */}
      <div className="w-full lg:w-1/2 bg-gradient-to-br from-primary-container via-[#082827] to-primary p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden text-on-primary">
        <div className="absolute top-1/3 -left-20 w-80 h-80 rounded-full bg-secondary-fixed/20 blur-3xl pointer-events-none" />
        <div className="absolute bottom-10 right-10 w-96 h-96 rounded-full bg-secondary/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 flex items-center gap-3">
          <Link href="/login" className="flex items-center gap-3 group">
            <div className="w-10 h-10 rounded-full bg-surface-container-lowest flex items-center justify-center shadow-md">
              <span className="material-symbols-outlined text-secondary text-2xl group-hover:scale-110 transition-transform">
                medication
              </span>
            </div>
            <div>
              <span className="text-xl font-extrabold tracking-tight block text-on-primary">
                Tabura
              </span>
              <span className="text-[10px] text-secondary-fixed font-bold tracking-widest uppercase block">
                {isDoctor ? "Clinician Portal" : "Serene Pulse"}
              </span>
            </div>
          </Link>
        </div>

        <div className="relative z-10 my-12 max-w-lg">
          <span className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 text-secondary-fixed text-xs font-semibold backdrop-blur-md mb-6 border border-white/10">
            <span className="w-2 h-2 rounded-full bg-secondary-fixed animate-pulse" />
            {isDoctor ? "Clinician Onboarding" : "Personal Health Companion"}
          </span>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-on-primary tracking-tight leading-tight mb-4">
            {isDoctor
              ? "Join the Tabura express teleconsultation network."
              : "Start your journey to effortless medication adherence."}
          </h1>
          <p className="text-sm sm:text-base text-on-primary-container leading-relaxed mb-8">
            {isDoctor
              ? "Manage 5–10 minute express consultation queues, review attached spacing-guard snapshots, and host Jitsi video sessions."
              : "Manage prescriptions, scan tablet strips with AI, check food & drug interactions, and generate doctor-ready visit summaries in one place."}
          </p>

          <div className="space-y-3.5">
            {(isDoctor
              ? [
                "Toggle live ONLINE, BUSY, or OFFLINE availability",
                "Inspect auto-attached medication & conflict snapshots",
                "Launch split-screen Jitsi Meet teleconsultation rooms",
                "Record structured clinical assessments and follow-ups",
              ]
              : [
                "Intelligent dose notifications adapted to your daily schedule",
                "Real-time food and cabinet drug interaction guidance",
                "AI prescription & strip scanner with auto-populated doses",
                "One-click printable Physician Visit Summary",
              ]
            ).map((feat, idx) => (
              <div
                key={idx}
                className="flex items-center gap-3 text-xs sm:text-sm text-on-primary"
              >
                <span className="w-6 h-6 rounded-full bg-secondary-fixed/20 text-secondary-fixed flex items-center justify-center text-xs font-bold shrink-0">
                  ✓
                </span>
                <span>{feat}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-on-primary-container/80 pt-6 border-t border-white/10">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-secondary-fixed text-base">
              verified
            </span>
            <span>
              {isDoctor ? "Clinician Profile Provisioning" : "Private Personal Health Vault"}
            </span>
          </div>
          <span>{isDoctor ? "Doctor Account" : "Free Account"}</span>
        </div>
      </div>

      {/* RIGHT COLUMN: Sign Up Form */}
      <main className="w-full lg:w-1/2 flex items-center justify-center p-6 sm:p-12 lg:p-16">
        <div className="max-w-md w-full animate-enter">
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-primary tracking-tight mb-2">
              {isDoctor ? "Create a doctor account" : "Create an account"}
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant">
              {isDoctor
                ? "Register your clinician profile to access the Doctor Portal dashboard."
                : "Set up your profile to track prescriptions, daily doses, and bottle supply."}
            </p>
          </div>

          {/* Role Switcher */}
          <div
            role="tablist"
            aria-label="Select account role"
            className="grid grid-cols-2 p-1 rounded-2xl bg-surface-container-low border border-surface-variant/40 mb-6"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isDoctor}
              onClick={() => handleRoleSwitch("PATIENT")}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${!isDoctor
                ? "bg-primary text-on-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
                }`}
            >
              <span className="material-symbols-outlined text-base">person</span>
              <span>Patient</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isDoctor}
              onClick={() => handleRoleSwitch("DOCTOR")}
              className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${isDoctor
                ? "bg-primary text-on-primary shadow-xs"
                : "text-on-surface-variant hover:text-on-surface"
                }`}
            >
              <span className="material-symbols-outlined text-base">stethoscope</span>
              <span>Doctor</span>
            </button>
          </div>

          {!isDoctor && (
            <>
              <div className="grid grid-cols-2 gap-3 mb-6">
                <button
                  onClick={() => {
                    setError("");
                    setInfoNotice(
                      "OAuth SSO is disabled in local mode — create your account with email below."
                    );
                  }}
                  type="button"
                  className="py-2.5 px-4 rounded-2xl bg-surface-container-low hover:bg-surface-container border border-surface-variant/40 flex items-center justify-center gap-2 text-xs font-bold text-on-surface transition-all cursor-pointer shadow-xs"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                    />
                  </svg>
                  <span>Google</span>
                </button>

                <button
                  onClick={() => {
                    setError("");
                    setInfoNotice(
                      "Apple ID SSO is disabled in local mode — create your account with email below."
                    );
                  }}
                  type="button"
                  className="py-2.5 px-4 rounded-2xl bg-surface-container-low hover:bg-surface-container border border-surface-variant/40 flex items-center justify-center gap-2 text-xs font-bold text-on-surface transition-all cursor-pointer shadow-xs"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 170 170">
                    <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.69-3.04-7.6-7.79-11.74-14.25-5.99-9.35-10.74-20.08-14.25-32.18-3.51-12.1-5.26-23.47-5.26-34.12 0-14.92 3.66-27.13 10.98-36.63 7.32-9.5 16.59-14.34 27.81-14.52 4.8 0 10.16 1.34 16.08 4.02 5.92 2.68 9.77 4.09 11.55 4.23 1.34-.14 5.37-1.63 12.09-4.48 6.72-2.85 12.35-4.15 16.89-3.9 12.44.8 22.25 5.32 29.43 13.56-10.9 6.64-16.23 15.82-16 27.53.22 9.24 3.82 17.02 10.8 23.34 6.98 6.32 15.19 9.87 24.63 10.65-2.02 6.09-4.46 12.17-7.33 18.24zM119.22 31.93c0-7.33 2.66-14.25 7.98-20.76 5.32-6.51 11.85-10.43 19.59-11.76.22 1.33.33 2.56.33 3.69 0 7.33-2.73 14.36-8.19 21.09-5.46 6.73-12.08 10.59-19.86 11.58.07-1.35.15-2.63.15-3.84z" />
                  </svg>
                  <span>Apple ID</span>
                </button>
              </div>

              <div className="flex items-center gap-3 my-6">
                <div className="flex-1 h-px bg-surface-variant/40" />
                <span className="text-[11px] text-on-surface-variant uppercase font-bold tracking-wider">
                  Or with email
                </span>
                <div className="flex-1 h-px bg-surface-variant/40" />
              </div>
            </>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-xs"
                placeholder={isDoctor ? "e.g. Dr. Ananya Rao" : "e.g. M Nithin"}
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                {isDoctor ? "Work Email" : "Email Address"}
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-xs"
                placeholder={isDoctor ? "doctor@tabura.local" : "name@domain.com"}
              />
            </div>

            {isDoctor && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                    Specialty
                  </label>
                  <input
                    type="text"
                    value={specialty}
                    onChange={(e) => setSpecialty(e.target.value)}
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-xs"
                    placeholder="Internal Medicine"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                    Clinician Code
                  </label>
                  <input
                    type="text"
                    value={clinicianCode}
                    onChange={(e) => setClinicianCode(e.target.value)}
                    required
                    className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-xs"
                    placeholder="DOC-104"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                Create Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full px-4 py-3 rounded-2xl bg-surface-container-lowest border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary shadow-xs"
                  placeholder="At least 8 characters"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-on-surface-variant hover:text-on-surface text-xs font-bold cursor-pointer"
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <div className="flex items-start gap-2 pt-2 text-xs">
              <input
                type="checkbox"
                id="terms"
                checked={agreeTerms}
                onChange={(e) => {
                  setAgreeTerms(e.target.checked);
                  if (e.target.checked) setTermsError(false);
                }}
                className="mt-0.5 rounded text-secondary focus:ring-secondary cursor-pointer"
              />
              <label
                htmlFor="terms"
                className="text-on-surface-variant leading-relaxed cursor-pointer"
              >
                {isDoctor
                  ? "I confirm I am registering a clinician profile for the Tabura academic teleconsultation demo."
                  : "I understand Tabura is a personal medication reminder companion and does not replace professional medical advice."}
              </label>
            </div>

            {termsError && (
              <p
                role="alert"
                className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2 rounded-xl animate-enter"
              >
                Please confirm the acknowledgment checkbox to continue.
              </p>
            )}

            {infoNotice && (
              <p className="text-xs font-medium text-primary bg-secondary-fixed/20 px-3.5 py-2 rounded-xl animate-enter">
                {infoNotice}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2 rounded-xl animate-enter"
              >
                {error}
              </p>
            )}

            <ActionButton
              type="submit"
              isLoading={isLoading}
              loadingLabel="Creating account..."
              className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-bold text-xs shadow-md flex items-center justify-center gap-2 cursor-pointer mt-4"
            >
              <span className="material-symbols-outlined text-base text-secondary-fixed">
                how_to_reg
              </span>
              <span>
                {isDoctor ? "Create Doctor Account" : "Create Health Account"}
              </span>
            </ActionButton>
          </form>

          <p className="text-center text-xs text-on-surface-variant mt-8">
            Already have an account?{" "}
            <Link href="/login" className="text-secondary font-bold hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}