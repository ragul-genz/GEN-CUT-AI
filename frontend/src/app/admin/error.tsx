"use client";

import { ErrorState } from "@/components/shared/error-state";

export default function AdminError({
  error,
  reset,
}: {
  error: Error;
  reset: () => void;
}) {
  return (
    <ErrorState
      title="Admin console error"
      description={error.message || "Unable to load admin operations."}
      onRetry={reset}
    />
  );
}
