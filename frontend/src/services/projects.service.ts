import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { AspectRatio } from "@/types";

export interface CreateProjectPayload {
  title: string;
  description?: string;
  category: string;
  editing_style: string;
  aspect_ratio: AspectRatio;
  export_resolution: "720p" | "1080p" | "4K";
  fps: number;
  raw_assets: Array<Record<string, unknown>>;
  reference_asset?: Record<string, unknown> | null;
  instructions: Record<string, unknown>;
  export_settings: Record<string, unknown>;
}

export interface BackendProject {
  id: string;
  owner_id: string;
  title: string;
  description?: string | null;
  category: string;
  editing_style: string;
  aspect_ratio: AspectRatio;
  export_resolution: string;
  fps: number;
  status: string;
  raw_assets: Array<Record<string, unknown>>;
  reference_asset?: Record<string, unknown> | null;
  instructions: Record<string, unknown>;
  export_settings: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export const projectsService = {
  list: (token?: string | null) =>
    apiClient.get<BackendProject[]>(API_ENDPOINTS.projects.list, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  create: (payload: CreateProjectPayload, token?: string | null) =>
    apiClient.post<BackendProject>(API_ENDPOINTS.projects.list, payload, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  getById: (id: string, token?: string | null) =>
    apiClient.get<BackendProject>(API_ENDPOINTS.projects.detail(id), {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),
};
