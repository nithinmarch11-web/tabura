"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { getInitials, type ShellUser } from "./AppShell";

interface HeaderProps {
  title?: string;
  subtitle?: string;
  user?: ShellUser | null;
  onAddMedication?: () => void;
}

export default function Header({
  title = "Wednesday, October 29",
  subtitle = "Daily Overview",
  user,
  onAddMedication,
}: HeaderProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showNotifications) return;
    const handleOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowNotifications(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [showNotifications]);

  const initials = getInitials(user?.name);

  return (
    <header className="sticky top-0 z-30 h-20 bg-surface/85 backdrop-blur-xl border-b border-outline-variant/30 px-6 sm:px-8 flex items-center justify-between gap-4 transition-colors duration-200">
      {/* Title & Subtitle */}
      <div className="flex flex-col min-w-0">
        <span className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
          {subtitle}
        </span>
        <h1 className="text-xl sm:text-2xl font-bold text-on-surface tracking-tight truncate">
          {title}
        </h1>
      </div>

      {/* Center/Right Controls */}
      <div className="flex items-center gap-3 sm:gap-4">
        {/* Search Bar */}
        <div className="relative hidden md:flex items-center w-64 lg:w-80 bg-surface-container-lowest border border-outline-variant/50 rounded-full px-4 py-2 shadow-xs focus-within:ring-2 focus-within:ring-secondary/40 focus-within:border-secondary transition-[border-color,box-shadow] duration-200">
          <span className="material-symbols-outlined text-outline text-[18px] mr-2 shrink-0">
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search medications, doses, doctors..."
            className="bg-transparent w-full text-on-surface placeholder:text-outline text-xs focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-outline hover:text-on-surface press-scale cursor-pointer"
              aria-label="Clear search"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          )}
        </div>

        {/* Notifications Button & Dropdown */}
        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setShowNotifications((prev) => !prev)}
            className="group relative flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-lowest border border-outline-variant/50 text-on-surface hover:bg-surface-container shadow-xs press-scale cursor-pointer"
            aria-label="Notifications"
            aria-expanded={showNotifications}
          >
            <span className="material-symbols-outlined text-[20px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-110">
              notifications
            </span>
            <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-secondary-fixed ring-2 ring-surface-container-lowest" />
          </button>

          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-surface-container-lowest border border-outline-variant/40 rounded-2xl shadow-xl p-4 z-50 animate-popover-in">
              <div className="flex items-center justify-between pb-2 border-b border-surface-container-high mb-2">
                <span className="font-bold text-xs uppercase tracking-wider text-on-surface">
                  Notifications
                </span>
                <span className="text-[10px] font-bold text-secondary bg-secondary-fixed/30 px-2 py-0.5 rounded-full">
                  2 New
                </span>
              </div>
              <div className="flex flex-col gap-2.5 text-xs">
                <Link
                  href="/refills"
                  onClick={() => setShowNotifications(false)}
                  className="p-2.5 rounded-xl bg-error-container/20 border border-error/20 flex gap-2 hover:bg-error-container/30 press-scale"
                >
                  <span className="material-symbols-outlined text-error text-[18px] shrink-0 mt-0.5">
                    warning
                  </span>
                  <div>
                    <p className="font-semibold text-on-surface">Amlodipine refill due</p>
                    <p className="text-on-surface-variant text-[11px]">Only 4 pills left in current bottle.</p>
                  </div>
                </Link>
                <Link
                  href="/schedule"
                  onClick={() => setShowNotifications(false)}
                  className="p-2.5 rounded-xl bg-secondary-container/20 border border-secondary/20 flex gap-2 hover:bg-secondary-container/30 press-scale"
                >
                  <span className="material-symbols-outlined text-secondary text-[18px] shrink-0 mt-0.5">
                    schedule
                  </span>
                  <div>
                    <p className="font-semibold text-on-surface">Afternoon dose reminder</p>
                    <p className="text-on-surface-variant text-[11px]">Vitamin D3 1000 IU scheduled for 3:00 PM.</p>
                  </div>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Add Medication CTA */}
        <button
          type="button"
          onClick={onAddMedication}
          className="group flex items-center gap-1.5 bg-primary text-on-primary font-semibold text-xs sm:text-sm px-4 py-2.5 rounded-full hover:bg-primary-container shadow-sm hover:shadow press-scale cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:rotate-90">
            add
          </span>
          <span className="hidden sm:inline">Add Medication</span>
          <span className="sm:hidden">Add</span>
        </button>

        {/* User Avatar */}
        <Link
          href="/settings"
          className="flex items-center gap-2 pl-2 border-l border-outline-variant/40 press-scale"
          title={user?.name ? `${user.name} — Settings & Medical ID` : "Settings & Medical ID"}
        >
          <div className="w-9 h-9 rounded-full bg-primary-container text-secondary-fixed font-bold text-xs flex items-center justify-center ring-2 ring-secondary-fixed/30 hover:ring-secondary-fixed transition-shadow duration-200">
            {initials}
          </div>
        </Link>
      </div>
    </header>
  );
}