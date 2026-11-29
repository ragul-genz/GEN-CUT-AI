import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface Step9bVideoThumbnail {
  index: number;
  timestamp_sec: number;
  width: number;
  height: number;
  object_key: string;
}

export interface Step9bStoryboard {
  object_key?: string;
  columns?: number;
  rows?: number;
  tile_width?: number;
  tile_height?: number;
  frame_count?: number;
  timestamps?: number[];
}

export interface Step9bSceneItem {
  id: string;
  index: number;
  start_sec: number;
  end_sec: number;
  duration_sec: number;
  start_frame: number;
  end_frame: number;
  thumbnail_key: string | null;
  detector: string;
}

export interface Step9bVideoAnalysis {
  id: string;
  owner_id: string;
  project_id: string | null;
  job_id: string | null;
  object_key: string;
  filename: string;
  file_size_bytes: number;
  status: "queued" | "processing" | "completed" | "failed" | string;
  progress: number;
  stage_message: string;
  error_message: string | null;
  video_metadata: {
    duration_seconds?: number;
    width?: number;
    height?: number;
    resolution?: string;
    fps?: number;
    video_codec?: string;
    audio_codec?: string | null;
    audio_sample_rate?: number | null;
    audio_channels?: number;
    bitrate_kbps?: number;
    file_size_bytes?: number;
    has_audio?: boolean;
  };
  thumbnails: Step9bVideoThumbnail[];
  storyboard: Step9bStoryboard;
  scenes: Step9bSceneItem[];
  audio_object_key: string | null;
  waveform: {
    samples?: number[];
    sample_rate?: number;
    bucket_count?: number;
  };
  created_at: string;
  updated_at: string;
}

export interface AnalyzeVideoQueued {
  video_id: string;
  job_id: string | null;
  project_id: string | null;
  status: string;
  progress: number;
  stage_message: string;
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const videoAnalysisService = {
  analyzeFromObjectKey: (
    payload: {
      object_key: string;
      project_id?: string;
      thumbnail_timestamps?: number[];
      thumbnail_count?: number;
      scene_threshold?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<AnalyzeVideoQueued>(API_ENDPOINTS.video.analyze, payload, {
      token: resolveToken(token),
    }),

  getAnalysis: (videoId: string, token?: string | null) =>
    apiClient.get<Step9bVideoAnalysis>(API_ENDPOINTS.video.analysis(videoId), {
      token: resolveToken(token),
    }),

  retry: (videoId: string, token?: string | null) =>
    apiClient.post<AnalyzeVideoQueued>(API_ENDPOINTS.video.retry(videoId), undefined, {
      token: resolveToken(token),
    }),
};
