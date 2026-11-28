"use client";

import { ErrorState } from "@/components/shared/error-state";

export default function AppError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Workspace error"
      description={error.message || "Could not load your creator workspace."}
      onRetry={reset}
    />
  );
}
