"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import AppShell from "@/components/AppShell";
import { Spinner } from "@/components/MotionUI";
import { SkeletonBlock } from "@/components/Skeletons";

interface InteractionAlert {
  severity: "warning" | "caution" | "safe";
  title: string;
  details: string;
  recommendation: string;
  citation: string;
}

interface ChatMessage {
  id: string;
  sender: "user" | "ai";
  timestamp: string;
  text: string;
  interactionAlert?: InteractionAlert;
}

interface PatientProfile {
  id: string;
  name: string;
  email: string;
}

interface ActiveMedication {
  id: string;
  name: string;
  dosage: string;
  frequency: string;
  scheduleTimes: string;
  instructions: string | null;
  stockCount: number;
  lowStockAlert: number;
  isCritical: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "PT";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function buildWelcomeMessage(meds: ActiveMedication[]): ChatMessage {
  if (meds.length === 0) {
    return {
      id: "welcome",
      sender: "ai",
      timestamp: "Ready",
      text: "Welcome to Tabura Pharmacology Copilot. Add medications in your Digital Medicine Cabinet to unlock personalized drug-drug and food-drug interaction checks, or ask any general medication question below.",
    };
  }

  return {
    id: "welcome",
    sender: "ai",
    timestamp: "Ready",
    text: `Connected to your active medication profile (${meds.length} prescription${meds.length === 1 ? "" : "s"}: ${meds.map((m) => `${m.name} ${m.dosage}`).join(", ")}). Ask me about food interactions, missed doses, timing, or side effects.`,
  };
}

export default function AssistantPage() {
  const [user, setUser] = useState<PatientProfile | null>(null);
  const [medications, setMedications] = useState<ActiveMedication[]>([]);
  const [isContextLoading, setIsContextLoading] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const feedBottomRef = useRef<HTMLDivElement>(null);
  const nextIdRef = useRef(1);

  useEffect(() => {
    let active = true;
    fetch("/api/assistant")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load assistant context");
        return (await res.json()) as {
          user: PatientProfile;
          medications: ActiveMedication[];
        };
      })
      .then((data) => {
        if (!active) return;
        setUser(data.user);
        setMedications(data.medications);
        setMessages([buildWelcomeMessage(data.medications)]);
      })
      .catch(() => {
        if (!active) return;
        setMessages([buildWelcomeMessage([])]);
      })
      .finally(() => {
        if (active) setIsContextLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    feedBottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, isTyping]);

  const quickPrompts = useMemo(() => {
    if (medications.length === 0) {
      return [
        "Can I drink grapefruit juice with blood pressure medicine?",
        "What should I do if I miss an evening dose?",
        "Is alcohol safe with daily prescriptions?",
        "Can I take ibuprofen with blood pressure medication?",
      ];
    }

    const first = medications[0];
    const second = medications[1];
    const prompts = [
      `Can I have grapefruit juice with ${first.name}?`,
      `What should I do if I miss my ${first.name} dose?`,
      `Best time and meal timing for ${first.name}?`,
    ];
    if (second) {
      prompts.push(`Are there interactions between ${first.name} and ${second.name}?`);
    } else {
      prompts.push(`Is alcohol or ibuprofen safe with ${first.name}?`);
    }
    return prompts;
  }, [medications]);

  const handleSend = async (textToSend?: string) => {
    const text = (textToSend ?? inputValue).trim();
    if (!text || isTyping) return;

    const userId = `msg-${nextIdRef.current++}`;
    const aiId = `msg-${nextIdRef.current++}`;
    const nowTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    const userMsg: ChatMessage = {
      id: userId,
      sender: "user",
      timestamp: nowTime,
      text,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputValue("");
    setIsTyping(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });

      const data = (await res.json()) as {
        text?: string;
        interactionAlert?: InteractionAlert;
        error?: string;
      };

      const aiReply: ChatMessage = {
        id: aiId,
        sender: "ai",
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        text: res.ok
          ? (data.text ?? "No response received.")
          : (data.error ?? "Unable to process your question right now."),
        interactionAlert: res.ok ? data.interactionAlert : undefined,
      };

      setMessages((prev) => [...prev, aiReply]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: aiId,
          sender: "ai",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          text: "Network error while contacting Tabura Copilot. Please try again.",
        },
      ]);
    } finally {
      setIsTyping(false);
    }
  };

  const criticalMeds = medications.filter((m) => m.isCritical);
  const lowStockMeds = medications.filter((m) => m.stockCount <= m.lowStockAlert);
  const pairwiseCount =
    medications.length >= 2 ? (medications.length * (medications.length - 1)) / 2 : 0;

  return (
    <AppShell
      title="AI Pharmacology Copilot"
      subtitle="Tabura Pharmacology Copilot • FDA Orange Book & Micromedex Connected"
    >
      <div className="flex flex-col w-full relative">
        {/* Ambient bioluminescent glows */}
        <div className="absolute -top-20 left-1/4 w-96 h-96 rounded-full bg-secondary-fixed/15 blur-3xl pointer-events-none -z-10" />
        <div className="absolute top-64 right-10 w-80 h-80 rounded-full bg-primary-fixed/20 blur-3xl pointer-events-none -z-10" />

        {/* Top Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-high text-on-surface-variant text-xs font-semibold tracking-wider uppercase">
                <span className="w-1.5 h-1.5 rounded-full bg-secondary-fixed animate-pulse" />
                Live Clinical AI
              </span>
              <span className="text-on-surface-variant text-xs">•</span>
              <span className="text-on-surface-variant text-xs font-medium">
                Pharmacology &amp; Food Radar
              </span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-primary tracking-tight">
              AI Pharmacology Copilot
            </h1>
            <p className="text-sm text-on-surface-variant mt-1">
              Ask questions about interactions, food warnings, timing, or side effect management.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMessages([buildWelcomeMessage(medications)])}
              className="px-4 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-all cursor-pointer"
            >
              Reset Chat
            </button>
            <span className="px-3 py-1.5 rounded-full bg-secondary-fixed/20 text-secondary text-xs font-bold flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-secondary animate-ping" />
              Prisma Context Active
            </span>
          </div>
        </div>

        {/* Main 12-Column Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start mb-8">
          {/* LEFT 8-COL: Conversational Canvas */}
          <div className="xl:col-span-8 flex flex-col gap-6">
            {/* Hero Orb Status Header */}
            <div className="bg-gradient-to-r from-primary-container via-tertiary-container to-primary-container text-on-primary rounded-3xl p-6 sm:p-7 shadow-md flex flex-col sm:flex-row items-center justify-between gap-6 relative overflow-hidden">
              <div className="flex items-center gap-5">
                {/* Animated Orb */}
                <div className="relative w-16 h-16 rounded-full flex items-center justify-center flex-shrink-0">
                  <div className="absolute inset-0 rounded-full bg-secondary-fixed/30 animate-ping opacity-75" />
                  <div className="relative w-14 h-14 rounded-full bg-gradient-to-tr from-secondary to-secondary-fixed flex items-center justify-center shadow-lg">
                    <span className="material-symbols-outlined text-primary text-2xl font-bold">
                      neurology
                    </span>
                  </div>
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="text-sm font-bold text-on-primary">Tabura Copilot Active</span>
                    <span className="px-2 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary-fixed text-[10px] font-bold uppercase">
                      Contraindications Engine
                    </span>
                  </div>
                  <p className="text-xs text-on-primary-container">
                    Real-time cross-referencing your {medications.length} active prescription
                    {medications.length === 1 ? "" : "s"} with clinical guidance.
                  </p>
                </div>
              </div>

              <div className="text-xs text-on-primary-container/90 bg-white/10 px-4 py-2 rounded-2xl border border-white/10 sm:text-right">
                <span className="block font-bold text-on-primary">
                  {criticalMeds.length > 0
                    ? `${criticalMeds.length} Critical Script${criticalMeds.length === 1 ? "" : "s"}`
                    : "Regimen Monitored"}
                </span>
                <span>
                  {lowStockMeds.length > 0
                    ? `${lowStockMeds.length} Low Supply Alert${lowStockMeds.length === 1 ? "" : "s"}`
                    : "Supply & Timing Synced"}
                </span>
              </div>
            </div>

            {/* Suggested Quick Question Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {quickPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isTyping}
                  onClick={() => void handleSend(prompt)}
                  className="px-3.5 py-1.5 rounded-full bg-surface-container-lowest hover:bg-surface-container border border-surface-variant/40 text-on-surface text-xs font-semibold press-scale whitespace-nowrap cursor-pointer shadow-xs disabled:opacity-60"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Chat Feed */}
            <div className="bg-surface-container-lowest rounded-3xl p-6 sm:p-8 shadow-sm border border-surface-variant/40 min-h-[420px] flex flex-col justify-between">
              <div className="space-y-6 overflow-y-auto max-h-[500px] pr-2">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col animate-enter ${
                      msg.sender === "user" ? "items-end" : "items-start"
                    }`}
                  >
                    <div className="flex items-center gap-2 mb-1 text-[11px] text-on-surface-variant font-medium">
                      <span>{msg.sender === "user" ? "You" : "Tabura Copilot"}</span>
                      <span>•</span>
                      <span>{msg.timestamp}</span>
                    </div>

                    {msg.sender === "user" ? (
                      <div className="max-w-xl bg-primary text-on-primary rounded-3xl rounded-tr-xs px-5 py-3.5 text-xs sm:text-sm leading-relaxed shadow-sm">
                        {msg.text}
                      </div>
                    ) : (
                      <div className="max-w-2xl bg-surface-container-low text-on-surface rounded-3xl rounded-tl-xs p-5 text-xs sm:text-sm leading-relaxed border border-surface-variant/30 space-y-4">
                        <p>{msg.text}</p>

                        {msg.interactionAlert && (
                          <div
                            className={`p-4 rounded-2xl border ${
                              msg.interactionAlert.severity === "warning"
                                ? "bg-amber-500/10 border-amber-500/30 text-amber-950"
                                : msg.interactionAlert.severity === "caution"
                                ? "bg-blue-500/10 border-blue-500/30 text-blue-950"
                                : "bg-emerald-500/10 border-emerald-500/30 text-emerald-950"
                            }`}
                          >
                            <div className="flex items-center gap-2 font-bold mb-2">
                              <span className="material-symbols-outlined text-lg">
                                {msg.interactionAlert.severity === "warning"
                                  ? "warning"
                                  : msg.interactionAlert.severity === "caution"
                                  ? "info"
                                  : "check_circle"}
                              </span>
                              <span>{msg.interactionAlert.title}</span>
                            </div>
                            <p className="text-xs leading-relaxed mb-3">
                              {msg.interactionAlert.details}
                            </p>
                            <div className="p-3 bg-surface-container-lowest rounded-xl text-xs font-medium border border-surface-variant/40 space-y-1">
                              <span className="font-bold text-primary block">
                                Recommended Action:
                              </span>
                              <p className="text-on-surface">
                                {msg.interactionAlert.recommendation}
                              </p>
                            </div>
                            <span className="text-[10px] text-on-surface-variant font-semibold mt-2 block">
                              Source: {msg.interactionAlert.citation}
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}

                {isTyping && (
                  <div className="flex flex-col items-start animate-enter" aria-busy="true" aria-label="Copilot thinking">
                    <div className="flex items-center gap-2 mb-1.5 text-[11px] text-on-surface-variant font-medium">
                      <span>Tabura Copilot</span>
                      <span>•</span>
                      <span className="text-secondary font-semibold">Checking active prescriptions...</span>
                    </div>
                    <div className="w-full max-w-md bg-surface-container-low rounded-3xl rounded-tl-xs p-5 border border-surface-variant/30 space-y-2.5">
                      <SkeletonBlock className="h-3.5 w-3/4 rounded-md" />
                      <SkeletonBlock className="h-3.5 w-full rounded-md" />
                      <SkeletonBlock className="h-3.5 w-5/6 rounded-md" />
                    </div>
                  </div>
                )}
                <div ref={feedBottomRef} />
              </div>

              {/* Chat Input Bar */}
              <div className="mt-6 pt-4 border-t border-surface-variant/40">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSend();
                  }}
                  className="flex items-center gap-2 bg-surface-container-low p-2 rounded-full border border-surface-variant/40 focus-within:ring-2 focus-within:ring-secondary transition-shadow duration-150"
                >
                  <button
                    type="button"
                    className="w-10 h-10 rounded-full hover:bg-surface-container text-on-surface-variant flex items-center justify-center press-scale cursor-pointer"
                    title="Voice dictation"
                  >
                    <span className="material-symbols-outlined text-xl">mic</span>
                  </button>
                  <input
                    type="text"
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    placeholder="Ask about your medications, food warnings, timing, or side effects..."
                    className="flex-1 bg-transparent px-2 text-xs sm:text-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!inputValue.trim() || isTyping}
                    aria-label="Send message"
                    className={`w-10 h-10 rounded-full flex items-center justify-center press-scale cursor-pointer ${
                      inputValue.trim() && !isTyping
                        ? "bg-primary text-on-primary hover:bg-primary-container shadow-sm"
                        : "bg-surface-container text-on-surface-variant/40 cursor-not-allowed"
                    }`}
                  >
                    {isTyping ? (
                      <Spinner className="w-4 h-4 text-secondary" />
                    ) : (
                      <span className="material-symbols-outlined text-xl text-secondary-fixed">
                        send
                      </span>
                    )}
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* RIGHT 4-COL: Patient Context Dossier */}
          <aside className="xl:col-span-4 flex flex-col gap-6">
            {/* Patient Context Card */}
            <div className="bg-surface-container-lowest rounded-3xl p-6 shadow-sm border border-surface-variant/40">
              <div className="flex items-center justify-between pb-4 border-b border-surface-variant/40">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-primary flex items-center justify-center text-on-primary font-bold text-sm">
                    {user ? getInitials(user.name) : "--"}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-primary">
                      {user ? user.name : isContextLoading ? "Loading profile..." : "Patient"}
                    </h3>
                    <p className="text-xs text-on-surface-variant">
                      {user?.email ?? "Authenticated Session"}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary text-[10px] font-bold">
                  Active Sync
                </span>
              </div>

              {/* Critical / Safety Radar Flag */}
              <div className="mt-4 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 flex items-start gap-3">
                <span className="material-symbols-outlined text-error text-xl shrink-0">
                  health_and_safety
                </span>
                <div className="text-xs">
                  <p className="font-bold text-red-950">Clinical Safety Radar</p>
                  <p className="text-red-900/80 mt-0.5">
                    {criticalMeds.length > 0
                      ? `Critical meds flagged: ${criticalMeds.map((m) => m.name).join(", ")}`
                      : medications.length > 0
                        ? "All active medications loaded from your SQLite cabinet."
                        : "No medications added yet."}
                  </p>
                </div>
              </div>

              {/* Active Prescriptions List */}
              <div className="mt-5">
                <h4 className="text-xs font-bold text-primary mb-3 uppercase tracking-wider">
                  Active Scripts Under Radar
                </h4>
                {isContextLoading ? (
                  <div className="space-y-2">
                    <SkeletonBlock className="h-11 w-full rounded-xl" />
                    <SkeletonBlock className="h-11 w-full rounded-xl" />
                  </div>
                ) : medications.length === 0 ? (
                  <div className="p-3 rounded-xl bg-surface-container-low text-xs text-on-surface-variant flex items-center justify-between">
                    <span>No active scripts yet</span>
                    <Link href="/medications" className="text-secondary font-bold hover:underline">
                      Add Meds
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs">
                    {medications.map((med) => (
                      <div
                        key={med.id}
                        className="p-2.5 rounded-xl bg-surface-container-low flex items-center justify-between border border-surface-variant/20"
                      >
                        <div>
                          <p className="font-bold text-on-surface">{med.name}</p>
                          <p className="text-[10px] text-on-surface-variant">
                            {med.dosage} • {med.frequency}
                          </p>
                        </div>
                        <span className="px-2 py-0.5 rounded-full bg-surface-container text-on-surface-variant text-[10px] font-semibold">
                          {med.isCritical ? "Critical" : `${med.stockCount} left`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Interaction Radar Matrix */}
              <div className="mt-5 pt-4 border-t border-surface-variant/30">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-bold text-primary">Pairwise Pairings Analyzed</span>
                  <span className="text-secondary font-bold">
                    {pairwiseCount} Combination{pairwiseCount === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="text-[11px] text-on-surface-variant">
                  {medications.length > 0
                    ? `Cross-checking ${medications.length} active medication${medications.length === 1 ? "" : "s"} on every prompt.`
                    : "Add prescriptions to compute pairwise drug-drug combinations."}
                </p>
              </div>
            </div>

            {/* Medical Disclaimer */}
            <div className="p-5 rounded-3xl bg-surface-container-low border border-surface-variant/40 text-xs text-on-surface-variant space-y-1.5">
              <span className="font-bold text-on-surface flex items-center gap-1.5">
                <span className="material-symbols-outlined text-secondary text-base">verified</span>
                Clinical Decision Support
              </span>
              <p className="text-[11px] leading-relaxed">
                Tabura Copilot provides pharmacology decision support based on your saved regimen.
                Always consult your prescribing clinician or pharmacist before making changes to your
                prescribed dosage.
              </p>
            </div>
          </aside>
        </div>
      </div>
    </AppShell>
  );
}
