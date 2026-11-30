import { env } from "@/lib/env";
import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface AiProcessingJob {
  id: string;
  project_id: string | null;
  celery_task_id: string | null;
  job_type:
    | "video_analysis"
    | "silence_detection"
    | "transcription"
    | "scene_detection"
    | "shorts_generation"
    | "video_render"
    | string;
  status: "queued" | "processing" | "completed" | "failed" | string;
  progress: number;
  stage_message: string;
  input_payload: Record<string, unknown>;
  result_payload: Record<string, unknown>;
  output_key: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface SilenceInterval {
  start: number;
  end: number;
  duration: number;
}

export interface SilenceDetectResult {
  noise_db: number;
  min_duration: number;
  silent_intervals: SilenceInterval[];
  keep_segments: SilenceInterval[];
  total_silence_seconds: number;
}

export interface SceneItem {
  id: string;
  index: number;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  thumbnail_key: string | null;
  transition_score: number;
}

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: Array<{ word: string; start: number; end: number }>;
}

export interface CaptionStyleConfig {
  mode: "sentence" | "word";
  font: string;
  size: number;
  color: string;
  position: "bottom" | "middle" | "top";
  animation: "none" | "fade" | "pop" | "typewriter";
}

export interface TranscriptState {
  project_id: string;
  stt_configured: boolean;
  stt_provider_detail: string;
  language: "en" | "ta";
  provider: string;
  segments: TranscriptSegment[];
  caption_style: CaptionStyleConfig;
}

export interface ShortCandidate {
  id: string;
  title: string;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  aspect_ratio: "9:16" | "16:9" | "1:1" | "4:5";
  energy_score: number;
  excerpt: string;
  method: string;
}

export interface ShortsSuggestResponse {
  aspect_ratio: string;
  source_duration_seconds: number;
  candidates: ShortCandidate[];
}

export interface AiInfraHealth {
  status: "healthy" | "degraded" | string;
  timestamp: string;
  ollama: "connected" | "disconnected" | string;
  configured_model: string;
  model_available: "available" | "unavailable" | string;
  ffmpeg: "installed" | "missing" | string;
  redis: "connected" | "disconnected" | string;
  celery_worker: "active" | "inactive" | string;
}

export interface AiSystemStatusReport {
  service: string;
  status: "healthy" | "degraded" | string;
  timestamp: string;
  ollama: {
    status: string;
    connected: boolean;
    base_url: string;
    version: string | null;
    configured_model: string;
    model_available: boolean;
    installed_models: string[];
    detail: string;
  };
  ffmpeg: {
    status: string;
    installed: boolean;
    binary: string;
    version: string | null;
    ffprobe_installed: boolean;
    ffprobe_version: string | null;
  };
  redis: {
    status: string;
    connected: boolean;
    version: string | null;
    detail: string;
  };
  celery_worker: {
    status: string;
    active: boolean;
    worker_count: number;
    workers: string[];
    detail: string;
  };
  database: {
    status: string;
    connected: boolean;
  };
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const aiEngineService = {
  getHealth: () => apiClient.get<AiInfraHealth>(API_ENDPOINTS.ai.health),

  getSystemStatus: () => apiClient.get<AiSystemStatusReport>(API_ENDPOINTS.ai.systemStatus),

  listJobs: (projectId?: string, token?: string | null) => {
    const query = projectId ? `?project_id=${encodeURIComponent(projectId)}` : "";
    return apiClient.get<AiProcessingJob[]>(`${API_ENDPOINTS.ai.jobs}${query}`, {
      token: resolveToken(token),
    });
  },

  getJob: (jobId: string, token?: string | null) =>
    apiClient.get<AiProcessingJob>(API_ENDPOINTS.ai.jobDetail(jobId), {
      token: resolveToken(token),
    }),

  retryJob: (jobId: string, token?: string | null) =>
    apiClient.post<AiProcessingJob>(API_ENDPOINTS.ai.retryJob(jobId), undefined, {
      token: resolveToken(token),
    }),

  enqueueMediaAnalysis: (
    projectId: string,
    payload: {
      object_key: string;
      noise_db?: number;
      min_silence?: number;
      scene_threshold?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<AiProcessingJob>(API_ENDPOINTS.ai.analyzeMedia(projectId), payload, {
      token: resolveToken(token),
    }),

  detectSilenceNow: (
    projectId: string,
    payload: { object_key: string; noise_db: number; min_duration: number },
    token?: string | null
  ) =>
    apiClient.post<SilenceDetectResult>(API_ENDPOINTS.ai.silenceDetect(projectId), payload, {
      token: resolveToken(token),
    }),

  getTranscript: (projectId: string, token?: string | null) =>
    apiClient.get<TranscriptState>(API_ENDPOINTS.ai.transcript(projectId), {
      token: resolveToken(token),
    }),

  enqueueTranscription: (
    projectId: string,
    payload: { object_key: string; language: "en" | "ta" },
    token?: string | null
  ) =>
    apiClient.post<AiProcessingJob>(API_ENDPOINTS.ai.transcribe(projectId), payload, {
      token: resolveToken(token),
    }),

  saveTranscript: (
    projectId: string,
    payload: {
      language: "en" | "ta";
      segments: TranscriptSegment[];
      caption_style: CaptionStyleConfig;
    },
    token?: string | null
  ) =>
    apiClient.put<TranscriptState>(API_ENDPOINTS.ai.transcript(projectId), payload, {
      token: resolveToken(token),
    }),

  downloadSrt: async (
    projectId: string,
    mode: "sentence" | "word",
    token?: string | null
  ): Promise<string> => {
    const base = env.apiUrl.replace(/\/+$/, "");
    const t = resolveToken(token);
    const resp = await fetch(
      `${base}${API_ENDPOINTS.ai.exportSrt(projectId)}?mode=${encodeURIComponent(mode)}`,
      {
        credentials: "include",
        headers: t ? { Authorization: `Bearer ${t}` } : {},
      }
    );
    if (!resp.ok) {
      throw new Error(`SRT export failed (${resp.status}). Save transcript lines first.`);
    }
    return resp.text();
  },

  suggestShorts: (
    projectId: string,
    payload: {
      object_key: string;
      aspect_ratio: "9:16" | "16:9" | "1:1" | "4:5";
      max_clips?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<ShortsSuggestResponse>(API_ENDPOINTS.ai.shorts(projectId), payload, {
      token: resolveToken(token),
    }),

  startRender: (
    projectId: string,
    payload: {
      segments: Array<{
        object_key: string;
        trim_in_sec: number;
        duration_sec: number;
        volume: number;
        transition_in: string;
        noise_reduction: boolean;
      }>;
      aspect_ratio: string;
      resolution: "720p" | "1080p" | "4K";
      fps: number;
      include_subtitles: boolean;
      denoise: boolean;
    },
    token?: string | null
  ) =>
    apiClient.post<AiProcessingJob>(API_ENDPOINTS.ai.render(projectId), payload, {
      token: resolveToken(token),
    }),
};
