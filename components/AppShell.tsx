"use client";

import { useEffect, useState } from "react";
import Sidebar from "./Sidebar";
import Header from "./Header";
import AddMedicationModal from "./AddMedicationModal";
import DoseReminderManager from "./DoseReminderManager";
import { ToastBanner } from "./MotionUI";

interface AppShellProps {
  children: React.ReactNode;
  title?: string;
  subtitle?: string;
}

export interface ShellUser {
  id: string;
  name: string;
  email: string;
}

export function getInitials(name?: string | null): string {
  if (!name || !name.trim()) return "U";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function AppShell({
  children,
  title,
  subtitle,
}: AppShellProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [addedToast, setAddedToast] = useState<string | null>(null);
  const [user, setUser] = useState<ShellUser | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  const handleAddMedication = (newMed: { name: string; dosage: string }) => {
    if (typeof window !== "undefined") {
      const existing = JSON.parse(localStorage.getItem("tabura_medications") || "[]");
      localStorage.setItem("tabura_medications", JSON.stringify([...existing, newMed]));
      window.dispatchEvent(new Event("tabura_med_added"));
    }
    setAddedToast(`${newMed.name} (${newMed.dosage}) added to regimen`);
    setTimeout(() => setAddedToast(null), 3500);
  };

  return (
    <div className="min-h-screen bg-surface flex flex-col">
      <Sidebar user={user} />
      <div className="lg:pl-72 flex flex-col flex-1 min-w-0 pt-16 lg:pt-0">
        <Header
          title={title}
          subtitle={subtitle}
          user={user}
          onAddMedication={() => setIsModalOpen(true)}
        />
        <main className="flex-1 w-full px-4 sm:px-8 py-6 sm:py-8 max-w-7xl mx-auto">
          <div className="animate-enter">{children}</div>
        </main>
      </div>

      <AddMedicationModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onAdd={handleAddMedication}
      />

      <DoseReminderManager />

      <ToastBanner
        message={addedToast}
        subtitle="Synced with Daily Schedule & Safety Radar"
        onDismiss={() => setAddedToast(null)}
      />
    </div>
  );
}