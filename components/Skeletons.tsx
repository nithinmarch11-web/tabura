import AppShell from "./AppShell";

export function SkeletonBlock({ className = "h-4 w-full rounded-xl" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton-box ${className}`} />;
}

export function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6 sm:gap-8 pb-12 animate-enter" aria-busy="true" aria-label="Loading dashboard">
      {/* Hero Banner Skeleton */}
      <div className="w-full rounded-3xl p-6 sm:p-8 lg:p-10 bg-primary-container shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex flex-col gap-3 flex-1">
            <div className="skeleton-box-dark h-6 w-44 rounded-full" />
            <div className="skeleton-box-dark h-9 w-80 max-w-full rounded-xl" />
            <div className="skeleton-box-dark h-4 w-96 max-w-full rounded-lg" />
          </div>
          <div className="flex gap-2.5">
            <div className="skeleton-box-dark h-10 w-32 rounded-full" />
            <div className="skeleton-box-dark h-10 w-32 rounded-full" />
          </div>
        </div>
      </div>

      {/* 12-Col Bento Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-8 flex flex-col gap-6">
          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-6 sm:p-7 space-y-5">
            <div className="flex items-center justify-between pb-4 border-b border-surface-container-high">
              <div className="flex gap-2">
                <SkeletonBlock className="h-6 w-32 rounded-full" />
                <SkeletonBlock className="h-6 w-40 rounded-full" />
              </div>
              <SkeletonBlock className="h-4 w-24 rounded-full" />
            </div>
            <div className="flex items-center gap-4">
              <SkeletonBlock className="w-14 h-14 rounded-2xl shrink-0" />
              <div className="space-y-2 flex-1">
                <SkeletonBlock className="h-6 w-48 rounded-lg" />
                <SkeletonBlock className="h-4 w-64 rounded-lg" />
              </div>
            </div>
            <div className="flex gap-3 pt-4 border-t border-surface-container-high">
              <SkeletonBlock className="h-11 flex-1 rounded-full" />
              <SkeletonBlock className="h-11 w-32 rounded-full" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-5 space-y-3">
                <SkeletonBlock className="h-4 w-28 rounded-md" />
                <SkeletonBlock className="h-7 w-24 rounded-lg" />
                <SkeletonBlock className="h-2 w-full rounded-full" />
              </div>
            ))}
          </div>

          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="rounded-2xl bg-surface-container-lowest border border-outline-variant/40 p-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <SkeletonBlock className="w-11 h-11 rounded-xl shrink-0" />
                  <div className="space-y-2">
                    <SkeletonBlock className="h-4 w-32 rounded-md" />
                    <SkeletonBlock className="h-3 w-48 rounded-md" />
                  </div>
                </div>
                <SkeletonBlock className="h-8 w-28 rounded-full" />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 flex flex-col gap-6">
          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-5 space-y-4">
            <SkeletonBlock className="h-5 w-36 rounded-lg" />
            <div className="grid grid-cols-7 gap-1.5">
              {Array.from({ length: 7 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-16 rounded-2xl" />
              ))}
            </div>
            <SkeletonBlock className="h-10 w-full rounded-2xl" />
          </div>
          <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/40 p-5 space-y-3">
            <SkeletonBlock className="h-5 w-40 rounded-lg" />
            <SkeletonBlock className="h-20 w-full rounded-2xl" />
            <SkeletonBlock className="h-20 w-full rounded-2xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export function PageCardsSkeleton({
  title,
  subtitle,
  columns = 3,
}: {
  title: string;
  subtitle: string;
  columns?: 2 | 3 | 4;
}) {
  const gridCols =
    columns === 4
      ? "sm:grid-cols-2 lg:grid-cols-4"
      : columns === 2
      ? "md:grid-cols-2"
      : "md:grid-cols-2 lg:grid-cols-3";

  return (
    <AppShell title={title} subtitle={subtitle}>
      <div className="flex flex-col gap-8 animate-enter" aria-busy="true" aria-label={`Loading ${title}`}>
        <div className="space-y-3">
          <SkeletonBlock className="h-6 w-44 rounded-full" />
          <SkeletonBlock className="h-10 w-72 max-w-full rounded-xl" />
          <SkeletonBlock className="h-4 w-96 max-w-full rounded-lg" />
        </div>

        <div className={`grid grid-cols-1 ${gridCols} gap-6`}>
          {Array.from({ length: columns * 2 }).map((_, i) => (
            <div key={i} className="rounded-3xl bg-surface-container-lowest border border-surface-variant/40 p-6 space-y-4">
              <div className="flex items-center gap-3">
                <SkeletonBlock className="w-12 h-12 rounded-2xl shrink-0" />
                <div className="space-y-2 flex-1">
                  <SkeletonBlock className="h-4 w-32 rounded-md" />
                  <SkeletonBlock className="h-3 w-20 rounded-md" />
                </div>
              </div>
              <SkeletonBlock className="h-16 w-full rounded-2xl" />
              <SkeletonBlock className="h-2 w-full rounded-full" />
              <div className="flex gap-2 pt-2">
                <SkeletonBlock className="h-9 flex-1 rounded-full" />
                <SkeletonBlock className="h-9 w-24 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
