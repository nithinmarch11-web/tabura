import { PageCardsSkeleton } from "@/components/Skeletons";

export default function AssistantLoading() {
  return (
    <PageCardsSkeleton
      title="AI Pharmacology Copilot"
      subtitle="Connecting FDA Orange Book & Micromedex..."
      columns={2}
    />
  );
}
