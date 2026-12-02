import AppShell from "@/components/AppShell";
import { DashboardSkeleton } from "@/components/Skeletons";

export default function Loading() {
  return (
    <AppShell title="Loading Overview" subtitle="Syncing Regimen Telemetry">
      <DashboardSkeleton />
    </AppShell>
  );
}
