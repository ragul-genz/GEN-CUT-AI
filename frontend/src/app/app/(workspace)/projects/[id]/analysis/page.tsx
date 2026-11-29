import { ReferenceIntelligenceWorkspace } from "@/features/analysis/components/reference-intelligence-workspace";

export default async function ProjectAnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ReferenceIntelligenceWorkspace projectId={id} />;
}
