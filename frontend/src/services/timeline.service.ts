import { env } from "@/lib/env";
import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { TimelineDocument } from "@/features/editing/types";

export interface TimelineRevision {
  id: string;
  version: number;
  label: string;
  created_at: string;
}

export interface TimelineResponse {
  project_id: string;
  version: number;
  timeline_state: Partial<TimelineDocument> & Record<string, unknown>;
  revisions: TimelineRevision[];
  updated_at: string;
}

export interface TimelineExportPayload {
  aspect_ratio: string;
  resolution: "720p" | "1080p" | "4K";
  fps: number;
  format: "mp4" | "mov" | "webm";
}

export interface TimelineExportResponse {
  job_id: string;
  project_id: string;
  status: string;
  message: string;
}

export function getMediaStreamUrl(objectKey: string, token?: string | null): string {
  const isLocalAbsolute = /^[A-Za-z]:[\\/]/.test(objectKey) || objectKey.startsWith("/");
  if (isLocalAbsolute && typeof window !== "undefined") {
    const tauriInternals = (
      window as unknown as {
        __TAURI_INTERNALS__?: { convertFileSrc?: (path: string, protocol?: string) => string };
      }
    ).__TAURI_INTERNALS__;
    if (tauriInternals?.convertFileSrc) {
      return tauriInternals.convertFileSrc(objectKey, "asset");
    }
  }
  const params = new URLSearchParams({ object_key: objectKey });
  if (token && token !== "dev-mock-token") {
    params.set("token", token);
  }
  const baseUrl = env.apiUrl.replace(/\/+$/, "");
  return `${baseUrl}${API_ENDPOINTS.uploads.mediaFile}?${params.toString()}`;
}

export const timelineService = {
  get: (projectId: string, token?: string | null) =>
    apiClient.get<TimelineResponse>(API_ENDPOINTS.projects.timeline(projectId), {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  save: (
    projectId: string,
    payload: {
      timeline_state: TimelineDocument;
      title?: string;
      create_revision?: boolean;
      revision_label?: string;
    },
    token?: string | null
  ) =>
    apiClient.put<TimelineResponse>(API_ENDPOINTS.projects.timeline(projectId), payload, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  restoreRevision: (projectId: string, revisionId: string, token?: string | null) =>
    apiClient.post<TimelineResponse>(
      API_ENDPOINTS.projects.restoreRevision(projectId, revisionId),
      undefined,
      {
        token: token && token !== "dev-mock-token" ? token : undefined,
      }
    ),

  queueExport: (
    projectId: string,
    payload: TimelineExportPayload,
    token?: string | null
  ) =>
    apiClient.post<TimelineExportResponse>(
      API_ENDPOINTS.projects.exportTimeline(projectId),
      payload,
      {
        token: token && token !== "dev-mock-token" ? token : undefined,
      }
    ),
};
