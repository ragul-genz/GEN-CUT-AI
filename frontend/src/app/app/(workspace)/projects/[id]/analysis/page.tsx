import { Suspense } from "react";
import { ReferenceIntelligenceWorkspace } from "@/features/analysis/components/reference-intelligence-workspace";

export function generateStaticParams() {
  return [{ id: "local" }];
}

export default async function ProjectAnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ReferenceIntelligenceWorkspace projectId={id} />
    </Suspense>
  );
}
