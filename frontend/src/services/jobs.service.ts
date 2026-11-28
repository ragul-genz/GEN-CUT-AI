import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { RenderJob } from "@/types";

export const jobsService = {
  enqueueRender: (projectId: string, token?: string | null) =>
    apiClient.post<RenderJob>(
      API_ENDPOINTS.jobs.list,
      { project_id: projectId, job_type: "export" },
      { token }
    ),

  getStatus: (jobId: string, token?: string | null) =>
    apiClient.get<RenderJob>(API_ENDPOINTS.jobs.detail(jobId), { token }),
};
