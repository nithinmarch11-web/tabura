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
          : "max-lg:-translate-x-full max-lg:opacity-0 max-lg:pointer-events-none"
          }`}
      >
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between px-2 pt-2">
            <Link href="/" className="flex items-center gap-3 group press-scale">
              <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-secondary-fixed to-[#38e5b0] flex items-center justify-center text-primary shadow-md transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-105">
                <span className="material-symbols-outlined text-[22px] font-bold -rotate-45">
                  pill
                </span>
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-xl tracking-tight text-white">Tabura</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-secondary-fixed/20 text-secondary-fixed border border-secondary-fixed/30 tracking-wider">
                    v2.4
                  </span>
                </div>
                <span className="text-[10px] text-primary-fixed-dim uppercase tracking-widest font-semibold">
                  Serene Health
                </span>
              </div>
            </Link>
          </div>

          <div className="px-1">
            <div className="p-3 rounded-2xl bg-primary-container/80 border border-white/5 flex items-center gap-3">
              <div className="relative flex items-center justify-center">
                <div className="w-3 h-3 rounded-full bg-secondary-fixed animate-ping absolute" />
                <div className="w-2.5 h-2.5 rounded-full bg-secondary-fixed relative" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">Next dose in 35m</p>
                <p className="text-[11px] text-primary-fixed-dim truncate">
                  Amlodipine • 5mg with water
                </p>
              </div>
            </div>
          </div>

          <nav className="relative flex flex-col gap-1" aria-label="Main navigation">
            {indicatorStyle && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-0 right-0 rounded-full bg-primary-container shadow-[0_0_18px_rgba(56,229,176,0.2)] transition-[transform,opacity] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)]"
                style={{
                  height: `${indicatorStyle.height}px`,
                  transform: `translate3d(0, ${indicatorStyle.top}px, 0)`,
                }}
              />
            )}

            {NAV_ITEMS.map((item) => {
              const isActive = activeHref === item.href;

              return (
                <Link
                  key={item.href}
                  ref={(el) => {
                    itemRefs.current[item.href] = el;
                  }}
                  href={item.href}
                  onClick={() => {
                    if (item.href !== pathname) {
                      setPendingHref(item.href);
                    }
                    setMobileOpen(false);
                  }}
                  aria-current={isActive ? "page" : undefined}
                  className={`group relative z-10 flex items-center justify-between px-4 py-2.5 rounded-full text-sm font-medium press-scale ${isActive
                    ? `${!indicatorStyle
                      ? "bg-primary-container shadow-[0_0_18px_rgba(56,229,176,0.2)]"
                      : ""
                    } text-secondary-fixed font-semibold`
                    : "text-primary-fixed-dim hover:bg-white/5 hover:text-white"
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="material-symbols-outlined text-[20px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110 group-active:scale-95">
                      {item.icon}
                    </span>
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-transform duration-150 group-hover:scale-105 ${item.badgeColor}`}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 border-t border-white/10 flex flex-col gap-2">
          <div className="p-2.5 rounded-2xl bg-white/5 flex items-center justify-between hover:bg-white/10 transition-colors duration-200">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-primary-container border border-secondary-fixed/40 flex items-center justify-center text-secondary-fixed font-bold text-sm shrink-0">
                {initials}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-xs font-bold text-white truncate">{displayName}</span>
                <span className="text-[11px] text-primary-fixed-dim">Patient ID #{patientCode}</span>
              </div>
            </div>
            <Link
              href="/settings"
              className="text-primary-fixed-dim hover:text-white p-1.5 rounded-full hover:bg-white/10 press-scale group shrink-0"
              title="Profile settings"
            >
              <span className="material-symbols-outlined text-[18px] transition-transform duration-200 group-hover:scale-110">
                manage_accounts
              </span>
            </Link>
          </div>

          <div className="flex items-center justify-between px-2 pt-1">
            <button
              type="button"
              onClick={handleSignOut}
              className="group flex items-center gap-1.5 text-xs text-primary-fixed-dim hover:text-secondary-fixed press-scale cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px] transition-transform duration-200 group-hover:-translate-x-0.5">
                logout
              </span>
              <span>Sign Out</span>
            </button>

            <a
              href={githubUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex items-center gap-1.5 text-xs text-primary-fixed-dim hover:text-secondary-fixed press-scale"
            >
              <span className="material-symbols-outlined text-[16px] transition-transform duration-200 group-hover:scale-110">
                code
              </span>
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </aside>
    </>
  );
}