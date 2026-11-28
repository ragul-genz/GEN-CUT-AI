"use client";

import * as React from "react";
import { checkBackendHealth } from "@/services/backend-health";
import type { BackendHealthStatus } from "@/types";

export function useBackendHealth() {
  const [health, setHealth] = React.useState<BackendHealthStatus | null>(null);
  const [isChecking, setIsChecking] = React.useState(true);

  const refresh = React.useCallback(async () => {
    setIsChecking(true);
    const result = await checkBackendHealth();
    setHealth(result);
    setIsChecking(false);
  }, []);

  React.useEffect(() => {
    let active = true;
    void checkBackendHealth().then((result) => {
      if (active) {
        setHealth(result);
        setIsChecking(false);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  return { health, isChecking, refresh };
}
