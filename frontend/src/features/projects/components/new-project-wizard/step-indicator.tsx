"use client";

import { Check } from "lucide-react";
import { WIZARD_STEPS } from "./types";
import { cn } from "@/lib/utils";

interface StepIndicatorProps {
  currentStep: number;
  maxVisitedStep: number;
  onSelectStep: (step: number) => void;
}

export function StepIndicator({
  currentStep,
  maxVisitedStep,
  onSelectStep,
}: StepIndicatorProps) {
  return (
    <nav
      aria-label="Project creation steps"
      className="overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3"
    >
      <ol className="flex min-w-[680px] items-center justify-between gap-2">
        {WIZARD_STEPS.map((step) => {
          const isCurrent = step.id === currentStep;
          const isCompleted = step.id < currentStep;
          const clickable = step.id <= maxVisitedStep;

          return (
            <li key={step.id} className="flex-1">
              <button
                type="button"
                disabled={!clickable}
                onClick={() => clickable && onSelectStep(step.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
                  isCurrent
                    ? "bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                    : isCompleted
                      ? "text-[var(--foreground)] hover:bg-[var(--surface-subtle)]"
                      : "text-[var(--muted-foreground)] opacity-70",
                  !clickable && "cursor-not-allowed"
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold",
                    isCurrent
                      ? "bg-[var(--brand-primary)] text-white"
                      : isCompleted
                        ? "bg-emerald-600 text-white"
                        : "border border-[var(--border)] bg-[var(--surface-subtle)]"
                  )}
                >
                  {isCompleted ? <Check className="h-3.5 w-3.5" /> : step.id}
                </span>
                <span className="truncate text-xs font-semibold">{step.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
