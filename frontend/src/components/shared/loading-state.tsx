import { Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface LoadingStateProps {
  label?: string;
  variant?: "spinner" | "cards";
  className?: string;
}

export function LoadingState({
  label = "Loading workspace...",
  variant = "spinner",
  className,
}: LoadingStateProps) {
  if (variant === "cards") {
    return (
      <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-3", className)}>
        <Skeleton className="h-40 w-full rounded-[20px]" />
        <Skeleton className="h-40 w-full rounded-[20px]" />
        <Skeleton className="h-40 w-full rounded-[20px]" />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex min-h-[240px] flex-col items-center justify-center gap-3 text-center",
        className
      )}
      role="status"
      aria-live="polite"
    >
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--brand-tint)] text-[var(--brand-primary)]">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
      <p className="text-sm font-medium text-[var(--muted-foreground)]">{label}</p>
    </div>
  );
}
