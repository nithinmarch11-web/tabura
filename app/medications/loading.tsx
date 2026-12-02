import { PageCardsSkeleton } from "@/components/Skeletons";

export default function MedicationsLoading() {
  return (
    <PageCardsSkeleton
      title="My Medications"
      subtitle="Loading Digital Medicine Cabinet..."
      columns={3}
    />
  );
}
