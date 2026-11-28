export type RenderJobStatus = "queued" | "running" | "completed" | "failed";

export interface RenderJob {
  id: string;
  projectId: string;
  celeryTaskId?: string;
  jobType: "probe" | "proxy" | "export";
  status: RenderJobStatus;
  progress: number;
  outputKey?: string;
  errorMessage?: string;
  createdAt: string;
}
