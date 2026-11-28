import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { BackendHealthStatus } from "@/types";

/**
 * Query backend readiness. Returns an offline status descriptor when backend is not running.
 */
export async function checkBackendHealth(): Promise<BackendHealthStatus> {
  try {
    return await apiClient.get<BackendHealthStatus>(API_ENDPOINTS.health, {
      timeoutMs: 3000,
    });
  } catch {
    return {
      service: "GEN CUT AI API",
      company: "GEN Z NEURAL-X",
      status: "offline",
      environment: "disconnected",
      timestamp: new Date().toISOString(),
      dependencies: {
        database: "unreachable",
        redis: "unreachable",
        celery: "unreachable",
        ffmpeg: "standby",
      },
    };
  }
}
