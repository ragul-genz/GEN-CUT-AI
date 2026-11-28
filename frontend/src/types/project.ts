export type ProjectStatus = "draft" | "processing" | "ready" | "archived";

export type AspectRatio = "16:9" | "9:16" | "1:1" | "4:5";

export interface VideoProject {
  id: string;
  ownerId: string;
  title: string;
  description?: string;
  aspectRatio: AspectRatio;
  fps: number;
  durationSeconds: number;
  status: ProjectStatus;
  updatedAt: string;
}
