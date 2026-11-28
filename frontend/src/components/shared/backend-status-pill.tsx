"use client";

import { Activity } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useBackendHealth } from "@/hooks/use-backend-health";

export function BackendStatusPill() {
  const { health, isChecking } = useBackendHealth();

  if (isChecking) {
    return (
      <Badge variant="outline">
        <Activity className="h-3 w-3 animate-pulse" />
        API: Checking
      </Badge>
    );
  }

  const isHealthy = health?.status === "healthy";

  return (
    <Badge variant={isHealthy ? "success" : "warning"}>
      <span
        className={`h-2 w-2 rounded-full ${
          isHealthy ? "bg-emerald-500" : "bg-amber-500"
        }`}
      />
      {isHealthy ? "API Online" : "API Standby"}
    </Badge>
  );
}
