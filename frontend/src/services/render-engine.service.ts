import { env } from "@/lib/env";
import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface Step9eRenderClipPayload {
  id: string;
  trackId: string;
  kind: "main" | "broll" | "overlay" | "text" | "captions" | "music" | "voice" | "sfx";
  title: string;
  objectKey?: string;
  subtitleText?: string;
  startSec: number;
  durationSec: number;
  trimInSec: number;
  sourceDurationSec: number;
  cropX?: number;
  cropY?: number;
  cropWidth?: number;
  cropHeight?: number;
  positionX: number;
  positionY: number;
  scale: number;
  rotation: number;
  speed: number;
  volume: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  noiseReduction: boolean;
  voiceClarity: boolean;
  color: {
    brightness: number;
    contrast: number;
    saturation: number;
    warmth: number;
    lutPreset: string;
  };
  transitionIn: { type: string; durationSec: number };
  transitionOut: { type: string; durationSec: number };
}

export interface Step9eRenderStartPayload {
  project_id: string;
  aspect_ratio: "9:16" | "16:9" | "1:1" | "4:5";
  resolution: "720p" | "1080p" | "4K";
  fps: number;
  export_format: "mp4";
  subtitle_format: "none" | "srt" | "vtt" | "both";
  burn_subtitles: boolean;
  denoise: boolean;
  clips: Step9eRenderClipPayload[];
  subtitle_style?: {
    font_family?: string;
    font_size?: number;
    text_color?: string;
    background_color?: string;
    position?: "bottom" | "middle" | "top";
    stroke_color?: string;
    stroke_width?: number;
    shadow?: string;
  };
}

export interface Step9eRenderJobStatus {
  id: string;
  owner_id: string;
  project_id: string;
  ai_job_id: string | null;
  status: "queued" | "processing" | "completed" | "cancelled" | "failed" | string;
  cancel_requested: boolean;
  progress: number;
  stage_message: string;
  error_message: string | null;
  aspect_ratio: string;
  resolution: string;
  fps: number;
  export_format: string;
  subtitle_format: string;
  filter_graph_summary: Record<string, unknown>;
  output_key: string | null;
  srt_output_key: string | null;
  vtt_output_key: string | null;
  output_bytes: number;
  rendered_duration_seconds: number;
  output_width: number;
  output_height: number;
  video_codec?: string | null;
  audio_codec?: string | null;
  created_at: string;
  updated_at: string;
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const renderEngineService = {
  start: (payload: Step9eRenderStartPayload, token?: string | null) =>
    apiClient.post<{
      job_id: string;
      ai_job_id: string | null;
      project_id: string;
      status: string;
      progress: number;
      stage_message: string;
    }>(API_ENDPOINTS.render.start, payload, { token: resolveToken(token) }),

  getStatus: (jobId: string, token?: string | null) =>
    apiClient.get<Step9eRenderJobStatus>(API_ENDPOINTS.render.status(jobId), {
      token: resolveToken(token),
    }),

  listHistory: (projectId?: string, token?: string | null) => {
    const qs = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
    return apiClient.get<Step9eRenderJobStatus[]>(`${API_ENDPOINTS.render.history}${qs}`, {
      token: resolveToken(token),
    });
  },

  cancel: (jobId: string, token?: string | null) =>
    apiClient.post<{ job_id: string; status: string; message: string }>(
      API_ENDPOINTS.render.cancel(jobId),
      {},
      { token: resolveToken(token) }
    ),

  retry: (jobId: string, token?: string | null) =>
    apiClient.post<{
      job_id: string;
      status: string;
      progress: number;
      stage_message: string;
    }>(API_ENDPOINTS.render.retry(jobId), {}, { token: resolveToken(token) }),

  deleteExport: (jobId: string, token?: string | null) =>
    apiClient.delete<{ job_id: string; status: string; message: string }>(
      API_ENDPOINTS.render.remove(jobId),
      { token: resolveToken(token) }
    ),

  downloadArtifactBlob: async (
    jobId: string,
    format: "mp4" | "srt" | "vtt",
    token?: string | null
  ): Promise<Blob> => {
    const base = env.apiUrl.replace(/\/+$/, "");
    const t = resolveToken(token);
    const resp = await fetch(`${base}${API_ENDPOINTS.render.download(jobId, format)}`, {
      credentials: "include",
      headers: t ? { Authorization: `Bearer ${t}` } : {},
    });
    if (!resp.ok) {
      throw new Error(`Download failed (${resp.status})`);
    }
    return resp.blob();
  },
};
