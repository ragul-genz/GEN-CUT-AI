import { EditorShell } from "@/components/editor/editor-shell";
import { TimelineWorkspace } from "@/features/editing";

export function generateStaticParams() {
  return [{ projectId: "local" }];
}

export default async function ProjectEditorPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;

  return (
    <EditorShell projectId={projectId}>
      <TimelineWorkspace projectId={projectId} />
    </EditorShell>
  );
}
