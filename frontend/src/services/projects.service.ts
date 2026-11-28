import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { VideoProject } from "@/types";

export interface CreateProjectPayload {
  title: string;
  description?: string;
  aspectRatio?: VideoProject["aspectRatio"];
  fps?: number;
}

export const projectsService = {
  list: (token?: string | null) =>
    apiClient.get<VideoProject[]>(API_ENDPOINTS.projects.list, { token }),

  create: (payload: CreateProjectPayload, token?: string | null) =>
    apiClient.post<VideoProject>(API_ENDPOINTS.projects.list, payload, { token }),

  getById: (id: string, token?: string | null) =>
    apiClient.get<VideoProject>(API_ENDPOINTS.projects.detail(id), { token }),
};
