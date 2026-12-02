import { PageCardsSkeleton } from "@/components/Skeletons";

export default function SettingsLoading() {
  return (
    <PageCardsSkeleton
      title="Settings & Medical ID"
      subtitle="Loading encrypted preferences..."
      columns={2}
    />
  );
}
