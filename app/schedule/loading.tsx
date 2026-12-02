import { PageCardsSkeleton } from "@/components/Skeletons";

export default function ScheduleLoading() {
  return (
    <PageCardsSkeleton
      title="Daily Schedule"
      subtitle="Loading today's dosage timeline..."
      columns={2}
    />
  );
}
