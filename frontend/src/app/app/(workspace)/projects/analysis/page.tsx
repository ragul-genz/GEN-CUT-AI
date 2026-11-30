"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import { ReferenceIntelligenceWorkspace } from "@/features/analysis/components/reference-intelligence-workspace";

function ProjectAnalysisQueryInner() {
  const searchParams = useSearchParams();
  const projectId = searchParams.get("id") ?? "";
  if (!projectId) {
    return (
      <div className="p-6 text-sm text-slate-400">
        Select a project from the Projects list to view AI analysis.
      </div>
    );
  }
  return <ReferenceIntelligenceWorkspace projectId={projectId} />;
}

export default function ProjectAnalysisQueryPage() {
  return (
    <React.Suspense fallback={null}>
      <ProjectAnalysisQueryInner />
    </React.Suspense>
  );
}
