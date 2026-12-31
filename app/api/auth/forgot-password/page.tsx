"use client";

import { useState } from "react";
import Link from "next/link";
import { ActionButton } from "@/components/MotionUI";

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState("");
    const [isLoading, setIsLoading] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isLoading) return;
        setError("");
        setMessage("");
        setIsLoading(true);

        try {
            const res = await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });
            const data = await res.json();
            if (!res.ok) {
                setError(data.error || "Unable to send reset link.");
            } else {
                setMessage(
                    data.message ||
                    "If an account exists for that email, a reset link has been sent."
                );
            }
        } catch {
            setError("Network error. Please try again.");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen bg-surface flex items-center justify-center p-6">
            <div className="w-full max-w-md bg-surface-container-lowest border border-surface-variant/40 rounded-3xl p-8 shadow-sm animate-enter">
                <div className="mb-6">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-secondary">
                        Tabura Account Recovery
                    </span>
                    <h1 className="text-2xl font-extrabold text-primary tracking-tight mt-1">
                        Forgot password?
                    </h1>
                    <p className="text-xs sm:text-sm text-on-surface-variant mt-1">
                        Enter your registered email and we&apos;ll send a 1-hour reset link.
                    </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-on-surface uppercase mb-2">
                            Email Address
                        </label>
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@domain.com"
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
                        loadingLabel="Sending link..."
                        className="w-full py-3.5 rounded-full bg-primary hover:bg-primary-container text-on-primary font-bold text-xs shadow-md cursor-pointer"
                    >
                        Send Reset Link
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
        </div>
    );
}