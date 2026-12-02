import { PageCardsSkeleton } from "@/components/Skeletons";

export default function AdherenceLoading() {
  return (
    <PageCardsSkeleton
      title="Adherence Analytics"
      subtitle="Loading telemetry metrics..."
      columns={4}
    />
  );
}
