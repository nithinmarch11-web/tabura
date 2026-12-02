import { PageCardsSkeleton } from "@/components/Skeletons";

export default function RefillsLoading() {
  return (
    <PageCardsSkeleton
      title="Refill Alerts & Logistics"
      subtitle="Checking inventory & pharmacy sync..."
      columns={3}
    />
  );
}
