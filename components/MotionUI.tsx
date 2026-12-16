"use client";

import { useEffect, useRef, useState } from "react";

interface SpinnerProps {
  className?: string;
  label?: string;
}

/** Minimal GPU-accelerated SVG spinner for primary buttons and inline busy indicators. */
export function Spinner({ className = "w-4 h-4", label = "Loading" }: SpinnerProps) {
  return (
    <svg
      className={`animate-spin shrink-0 ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      role="status"
      aria-label={label}
    >
      <circle
        className="opacity-25"
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        className="opacity-90"
        fill="currentColor"
        d="M4 12a8 8 0 018-8v3a5 5 0 00-5 5H4z"
      />
    </svg>
  );
}

interface ActionButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  isLoading?: boolean;
  loadingLabel?: string;
}

/** Primary action button wrapper that shows a spinner and prevents double-clicks while busy. */
export function ActionButton({
  isLoading = false,
  loadingLabel,
  disabled,
  children,
  className = "",
  ...rest
}: ActionButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || isLoading}
      aria-busy={isLoading}
      className={`press-scale disabled:cursor-not-allowed ${isLoading ? "opacity-85" : ""
        } ${className}`}
    >
      {isLoading ? (
        <span className="inline-flex items-center justify-center gap-2 animate-enter">
          <Spinner className="w-4 h-4" />
          {loadingLabel ? <span>{loadingLabel}</span> : children}
        </span>
      ) : (
        <span className="inline-flex items-center justify-center gap-2">
          {children}
        </span>
      )}
    </button>
  );
}

export interface SegmentedTabItem<T extends string> {
  id: T;
  label: string;
  icon?: string;
  badge?: string | number;
}

interface SegmentedTabsProps<T extends string> {
  items: SegmentedTabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  containerClassName?: string;
  pillClassName?: string;
  activeTextClassName?: string;
  inactiveTextClassName?: string;
  buttonClassName?: string;
}

/**
 * Segmented capsule navigation bar with a hardware-accelerated sliding indicator pill
 * animated exclusively via CSS transform and opacity.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onChange,
  containerClassName = "bg-surface-container-lowest p-1 rounded-full border border-surface-variant/40",
  pillClassName = "bg-primary shadow-sm",
  activeTextClassName = "text-on-primary",
  inactiveTextClassName = "text-on-surface-variant hover:text-on-surface",
  buttonClassName = "px-3.5 py-1.5 text-xs font-bold",
}: SegmentedTabsProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const hasMeasuredRef = useRef(false);
  const [pillRect, setPillRect] = useState<{ x: number; width: number; height: number } | null>(null);
  const [shouldAnimatePill, setShouldAnimatePill] = useState(false);

  useEffect(() => {
    const updatePill = () => {
      const container = containerRef.current;
      const activeEl = itemRefs.current[value];
      if (!container || !activeEl) return;

      const nextRect = {
        x: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
        height: activeEl.offsetHeight,
      };

      setPillRect((prev) => {
        if (
          prev &&
          prev.x === nextRect.x &&
          prev.width === nextRect.width &&
          prev.height === nextRect.height
        ) {
          return prev;
        }
        return nextRect;
      });

      if (!hasMeasuredRef.current) {
        hasMeasuredRef.current = true;
        window.requestAnimationFrame(() => {
          setShouldAnimatePill(true);
        });
      }
    };

    const rafId = window.requestAnimationFrame(updatePill);
    window.addEventListener("resize", updatePill);

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(updatePill) : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
      Object.values(itemRefs.current).forEach((el) => {
        if (el) observer.observe(el);
      });
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", updatePill);
      observer?.disconnect();
    };
  }, [value, items]);

  return (
    <div
      ref={containerRef}
      role="tablist"
      className={`relative inline-flex items-center select-none ${containerClassName}`}
    >
      {pillRect && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute left-0 top-0 rounded-full ${shouldAnimatePill
            ? "transition-[transform,width,height] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
            : ""
            } ${pillClassName}`}
          style={{
            width: `${pillRect.width}px`,
            height: `${pillRect.height}px`,
            transform: `translate3d(${pillRect.x}px, ${(containerRef.current?.clientHeight ?? pillRect.height) / 2 - pillRect.height / 2
              }px, 0)`,
          }}
        />
      )}

      {items.map((item) => {
        const isActive = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              itemRefs.current[item.id] = el;
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`relative z-10 rounded-full flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer press-scale transition-colors duration-200 ${buttonClassName} ${isActive ? activeTextClassName : inactiveTextClassName
              }`}
          >
            {item.icon && (
              <span className="material-symbols-outlined text-base transition-transform duration-200">
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center transition-colors duration-200 ${isActive
                  ? "bg-secondary-fixed text-primary"
                  : "bg-surface-container-high text-on-surface-variant"
                  }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface ToastBannerProps {
  message: string | null;
  subtitle?: string;
  icon?: string;
  onDismiss: () => void;
}

/** Animated floating feedback toast using fade-in + slide-up GPU entrance. */
export function ToastBanner({
  message,
  subtitle,
  icon = "check_circle",
  onDismiss,
}: ToastBannerProps) {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-50 bg-primary text-on-primary px-5 py-3 rounded-2xl shadow-xl flex items-center gap-3 border border-secondary-fixed/40 animate-toast-in"
    >
      <span className="material-symbols-outlined text-secondary-fixed text-xl shrink-0">
        {icon}
      </span>
      <div className="text-xs">
        <p className="font-bold">{message}</p>
        {subtitle && <p className="text-on-primary-container mt-0.5">{subtitle}</p>}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="ml-2 text-white/70 hover:text-white press-scale cursor-pointer"
      >
        <span className="material-symbols-outlined text-base">close</span>
      </button>
    </div>
  );
}