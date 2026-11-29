import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface SceneSegment {
  label: string;
  start_time: string;
  end_time: string;
  duration_seconds: number;
  summary: string;
}

export interface ReferenceAnalysis {
  scene_breakdown: SceneSegment[];
  cut_timing: {
    average_shot_length_seconds: number;
    fastest_cut_seconds: number;
    slowest_cut_seconds: number;
    beat_alignment: string;
  };
  editing_pace: {
    profile: string;
    cuts_per_minute: number;
    target_fps: number;
    energy_curve: string;
  };
  transition_types: Array<{ type: string; share_percent: number; usage: string }>;
  camera_movements: Array<{ movement: string; frequency: string }>;
  broll_placement: {
    target_coverage_percent: number;
    placement_rule: string;
    preferred_duration_seconds: string;
  };
  text_animation: {
    headline_preset: string;
    safe_zone: string;
  };
  music_synchronization: {
    audio_stream_detected: boolean;
    estimated_tempo_bpm: number;
    ducking_target_db: number;
    sync_strategy: string;
  };
  sound_effects: Array<{ cue: string; timing: string; level_db: number }>;
  color_grading: {
    profile: string;
    exposure_bias: string;
    saturation: string;
  };
  subtitle_style: {
    preset: string;
    word_grouping: string;
    emphasis_color: string;
  };
}

export interface ProbedClipSummary {
  filename: string;
  duration_seconds: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  has_audio: boolean;
  audio_channels: number;
  bitrate_kbps: number;
  ffprobe_verified: boolean;
}

export interface RawFootageAnalysis {
  probed_clips: ProbedClipSummary[];
  scene_detection: Array<{
    clip: string;
    segments: number;
    resolution: string;
    ffprobe_verified: boolean;
  }>;
  speech_recognition: {
    engine_status: string;
    language: string;
    segments: Array<{
      clip: string;
      start: string;
      end: string;
      preview_note: string;
    }>;
  };
  important_moments: Array<{
    clip: string;
    timestamp: string;
    label: string;
    confidence_mode: string;
  }>;
  silence_detection: {
    threshold_ms: number;
    windows: Array<{ clip: string; window: string; action: string }>;
  };
  audio_quality: {
    streams_with_audio: number;
    total_clips: number;
    recommended_target: string;
    ffprobe_channels: number;
  };
  movement_detection: Array<{
    clip: string;
    motion_class: string;
    stabilization_needed: boolean;
  }>;
  broll_opportunities: Array<{
    clip: string;
    window: string;
    suggestion: string;
  }>;
}

export interface EditingPlanStep {
  id: string;
  timestamp: string;
  source_clip: string;
  action: string;
  transition: string;
  audio_instruction: string;
  broll_recommendation: string;
  effects: string;
  duration_seconds: number;
  included: boolean;
}

export interface ProjectAnalysisReport {
  project_id: string;
  ai_backend_connected: boolean;
  analysis_mode: "ai_connected" | "integration_preview" | string;
  ffprobe_verified: boolean;
  ai_provider: string;
  disclaimer: string;
  prompt: string;
  reference_analysis: ReferenceAnalysis;
  raw_analysis: RawFootageAnalysis;
  editing_plan: EditingPlanStep[];
  approved: boolean;
  approved_at: string | null;
  approval_notes: string | null;
  updated_at: string;
}

export interface RunAnalysisPayload {
  raw_assets?: Array<Record<string, unknown>>;
  reference_asset?: Record<string, unknown> | null;
  prompt?: string;
}

export interface ApprovePlanPayload {
  plan_items: EditingPlanStep[];
  approval_notes?: string;
}

export const analysisService = {
  getAnalysis: (projectId: string, token?: string | null) =>
    apiClient.get<ProjectAnalysisReport>(API_ENDPOINTS.projects.analysis(projectId), {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  getAnalysisOptional: (projectId: string, token?: string | null) =>
    apiClient.get<ProjectAnalysisReport | null>(
      `${API_ENDPOINTS.projects.analysis(projectId)}?allow_empty=true`,
      {
        token: token && token !== "dev-mock-token" ? token : undefined,
      }
    ),

  runAnalysis: (
    projectId: string,
    payload: RunAnalysisPayload,
    token?: string | null
  ) =>
    apiClient.post<ProjectAnalysisReport>(
      API_ENDPOINTS.projects.analysis(projectId),
      payload,
      {
        token: token && token !== "dev-mock-token" ? token : undefined,
      }
    ),

  approvePlan: (
    projectId: string,
    payload: ApprovePlanPayload,
    token?: string | null
  ) =>
    apiClient.post<ProjectAnalysisReport>(
      API_ENDPOINTS.projects.approveAnalysis(projectId),
      payload,
      {
        token: token && token !== "dev-mock-token" ? token : undefined,
      }
    ),
};
