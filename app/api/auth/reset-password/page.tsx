"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ActionButton } from "@/components/MotionUI";

function ResetPasswordForm() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const token = searchParams.get("token") || "";

    const [password, setPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        setError("");
        setMessage("");

        if (!token) {
            setError("Missing reset token. Request a new link from Forgot Password.");
            return;
        }
        if (password.length < 6) {
            setError("Password must be at least 6 characters.");
            return;
        }
        if (password !== confirmPassword) {
            setError("Passwords do not match.");
            return;
        }

        setIsLoading(true);
        try {
            const res = await fetch("/api/auth/reset-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token, password }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "Failed to reset password.");
            } else {
                setMessage("Password updated. Redirecting to login...");
                setTimeout(() => router.push("/login"), 1400);
            }
        } catch {
            setError("Network error. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="w-full max-w-md bg-surface-container-lowest border border-surface-variant/40 rounded-3xl p-8 shadow-sm animate-enter">
            <div className="mb-6">
                <span className="text-[10px] font-bold uppercase tracking-widest text-secondary">
                    Tabura Security
                </span>
                <h1 className="text-2xl font-extrabold text-primary tracking-tight mt-1">
                    Set a new password
                </h1>
                <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
                    Choose a new password for your account.
                </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                        New Password
                    </label>
                    <input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 6 characters"
                        className="w-full px-4 py-3 rounded-2xl bg-surface border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                </div>

                <div>
                    <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                        Confirm Password
                    </label>
                    <input
                        type="password"
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full px-4 py-3 rounded-2xl bg-surface border border-surface-variant/40 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary"
                    />
                </div>

                {message && (
                    <p className="text-xs font-medium text-primary bg-secondary-fixed/25 px-3.5 py-2.5 rounded-xl">
                        {message}
                    </p>
                )}

                {error && (
                    <p
                        role="alert"
                        className="text-xs font-semibold text-error bg-error-container/30 px-3.5 py-2.5 rounded-xl"
                    >
                        {error}
                    </p>
                )}

                <ActionButton
                    type="submit"
                    isLoading={isLoading}
                    loadingLabel="Updating..."
                    className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-bold text-xs shadow-md cursor-pointer"
                >
                    Update Password
                </ActionButton>
            </form>

            <div className="mt-6 pt-4 border-t border-surface-variant/30 text-center">
                <Link
                    href="/login"
                    className="text-xs font-bold text-secondary hover:underline"
                >
                    ← Back to Sign In
                </Link>
            </div>
        </div>
    );
}

export default function ResetPasswordPage() {
    return (
        <div className="min-h-screen bg-surface flex items-center justify-center p-6">
            <Suspense fallback={<div className="text-xs text-on-surface-variant">Loading...</div>}>
                <ResetPasswordForm />
            </Suspense>
        </div>
    );
}