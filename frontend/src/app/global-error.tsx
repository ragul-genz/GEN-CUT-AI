"use client";

import { ErrorState } from "@/components/shared/error-state";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#ffffff] text-[#090a0f]">
        <ErrorState
          title="Critical application error"
          description="A fatal error occurred in the root layout."
          onRetry={reset}
        />
      </body>
    </html>
  );
}
