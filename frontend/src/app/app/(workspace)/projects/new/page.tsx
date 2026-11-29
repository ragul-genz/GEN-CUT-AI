import * as React from "react";
import { LoadingState } from "@/components/shared/loading-state";
import { NewProjectWizard } from "@/features/projects";

export default function NewProjectWizardPage() {
  return (
    <React.Suspense fallback={<LoadingState label="Loading project creation wizard..." />}>
      <NewProjectWizard />
    </React.Suspense>
  );
}
