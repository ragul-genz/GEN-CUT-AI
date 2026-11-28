"use client";

import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

interface ErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Something went wrong",
  description = "An unexpected issue interrupted this view. Please try again.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div className="flex min-h-[280px] items-center justify-center p-6">
      <Card className="w-full max-w-md border-[var(--border)]">
        <CardContent className="flex flex-col items-center gap-4 pt-6 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-[var(--danger)]">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="text-sm text-[var(--muted-foreground)]">{description}</p>
          </div>
          {onRetry ? (
            <Button onClick={onRetry} variant="outline" size="sm">
              <RotateCcw className="h-4 w-4" />
              Try again
            </Button>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
