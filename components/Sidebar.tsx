"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getInitials, type ShellUser } from "./AppShell";

const NAV_ITEMS = [
  { label: "Dashboard", href: "/", icon: "grid_view" },
  { label: "Today's Schedule", href: "/schedule", icon: "calendar_today" },
  { label: "My Medications", href: "/medications", icon: "medication" },
  { label: "Treatment History", href: "/history", icon: "history_edu" },
  {
    label: "Refill Alerts",
    href: "/refills",
    icon: "notifications_active",
    badge: "2",
    badgeColor: "bg-error-container text-on-error-container",
  },
  { label: "Adherence Reports", href: "/adherence", icon: "monitoring" },
  {
    label: "AI Assistant",
    href: "/assistant",
    icon: "neurology",
    badge: "AI",
    badgeColor: "bg-secondary-container text-on-secondary-container",
  },
  { label: "Settings", href: "/settings", icon: "settings" },
];

let lastNavIndicator: { top: number; height: number } | null = null;

export default function Sidebar({ user }: { user?: ShellUser | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [indicatorStyle, setIndicatorStyle] = useState<{ top: number; height: number } | null>(
    () => lastNavIndicator
  );
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  const displayName = user?.name || "Patient";
  const initials = getInitials(user?.name);
  const patientCode = user?.id ? user.id.slice(-4).toUpperCase() : "8491";
  const githubUrl = process.env.NEXT_PUBLIC_GITHUB_URL || "https://github.com";

  const handleSignOut = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  };

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const matchedItem = NAV_ITEMS.find((item) =>
    item.href === "/"
      ? pathname === "/"
      : pathname === item.href || pathname.startsWith(item.href + "/")
  );
  const activeHref = pendingHref ?? matchedItem?.href ?? "/";

  useEffect(() => {
    const syncIndicator = () => {
      const activeEl = itemRefs.current[activeHref];
      if (!activeEl) return;
      const next = { top: activeEl.offsetTop, height: activeEl.offsetHeight };
      lastNavIndicator = next;
      setIndicatorStyle(next);
    };

    const rafId = window.requestAnimationFrame(syncIndicator);
    window.addEventListener("resize", syncIndicator);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", syncIndicator);
    };
  }, [activeHref]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  return (
    <>
      <div className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-primary text-on-primary z-50 flex items-center justify-between px-4 shadow-md">
        <Link href="/" className="flex items-center gap-2.5 press-scale group">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-secondary-fixed to-[#38e5b0] flex items-center justify-center text-primary shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105">
            <span className="material-symbols-outlined text-[20px] font-bold">medication</span>
          </div>
          <span className="font-bold text-lg tracking-tight">Tabura</span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="p-2 rounded-lg hover:bg-primary-container text-on-primary press-scale cursor-pointer"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen}
        >
          <span className="material-symbols-outlined text-[24px] transition-transform duration-200 ease-out">
            {mobileOpen ? "close" : "menu"}
          </span>
        </button>
      </div>

      <div
        onClick={() => setMobileOpen(false)}
        aria-hidden={!mobileOpen}
        className={`lg:hidden fixed inset-0 bg-black/50 z-40 backdrop-blur-xs transition-opacity duration-[220ms] ease-out ${mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
      />

      <aside
        className={`fixed top-0 bottom-0 left-0 w-72 bg-primary text-on-primary z-50 flex flex-col justify-between p-4 shadow-lg transition-[transform,opacity] duration-[240ms] ease-out lg:translate-x-0 lg:opacity-100 lg:pointer-events-auto ${mobileOpen
            ? "max-lg:translate-x-0 max-lg:opacity-100 max-lg:pointer-events-auto"