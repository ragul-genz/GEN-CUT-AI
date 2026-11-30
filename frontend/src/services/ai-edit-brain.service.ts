import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export const SUPPORTED_AI_BRAIN_COMMANDS = [
  "Remove silence.",
  "Find best highlights.",
  "Create a 30-second short.",
  "Create a 60-second short.",
  "Generate Tamil captions.",
  "Generate English captions.",
  "Create Instagram reels.",
  "Create YouTube shorts.",
  "Find important moments.",
  "Create a professional clean edit.",
  "Suggest background music placement.",
  "Remove this scene.",
  "Make this section shorter.",
  "Add subtitles.",
  "Change background music.",
  "Make the opening cinematic.",
  "Improve transitions.",
] as const;

export interface AiBrainCapabilities {
  ollama_connected: boolean;
  base_url: string;
  ollama_version: string | null;
  installed_models: string[];
  selected_text_model: string | null;
  selected_vision_model: string | null;
  configured_text_model: string;
  configured_vision_model: string;
  hardware: {
    cpu_cores: number;
    container_ram_gb: number;
  };
  detail: string;
}

export interface AiBrainOperation {
  id: string;
  operation_type: string;
  title: string;
  description: string;
  start_sec: number;
  end_sec: number;
  confidence: number;
  params: Record<string, unknown>;
}

export interface AiBrainSection {
  label: string;
  start_sec: number;
  end_sec: number;
  section_type: string;
  confidence: number;
}

export interface AiBrainCaption {
  start_sec: number;
  end_sec: number;
  text: string;
  emphasis_words: string[];
  language: string;
  confidence: number;
}

export interface AiBrainMusicPlacement {
  start_sec: number;
  end_sec: number;
  mood: string;
  volume_percent: number;
  duck_under_speech: boolean;
  rationale: string;
  confidence: number;
}

export interface AiBrainClipProposal {
  id: string;
  kind: string;
  title: string;
  source_start_sec: number;
  source_end_sec: number;
  timeline_start_sec: number;
  duration_sec: number;
  operation_type: string;
  subtitle_text: string | null;
  confidence: number;
}

export interface AiBrainResult {
  summary: string;
  overall_confidence: number;
  suggested_crop: {
    aspect_ratio: "16:9" | "9:16" | "1:1" | "4:5";
    focus_x_percent: number;
    focus_y_percent: number;
    scale_percent: number;
    rationale: string;
    confidence: number;
  };
  operations: AiBrainOperation[];
  clips: AiBrainClipProposal[];
  highlights: AiBrainOperation[];
  hooks: AiBrainSection[];
  sections: AiBrainSection[];
  captions: AiBrainCaption[];
  music_placements: AiBrainMusicPlacement[];
  vision_analysis?: {
    vision_used?: boolean;
    visual_summary?: string;
    recommended_aspect_ratio?: string;
    observations?: Array<{
      frame_index: number;
      timestamp_sec: number;
      description: string;
      interest_score: number;
    }>;
  };
  timeline_json: Record<string, unknown>;
  non_destructive: boolean;
}

export interface AiBrainJob {
  id: string;
  owner_id: string;
  project_id: string;
  ai_job_id: string | null;
  mode: string;
  command: string;
  object_key: string | null;
  model_used: string | null;
  vision_model_used: string | null;
  status: "queued" | "processing" | "completed" | "failed" | "applied" | "rejected" | "reverted" | string;
  progress: number;
  stage_message: string;
  error_message: string | null;
  hardware_snapshot: Record<string, unknown>;
  sampled_frames: Array<{
    index: number;
    timestamp_sec: number;
    object_key: string;
  }>;
  ai_result: Partial<AiBrainResult>;
  applied_version: number | null;
  created_at: string;
  updated_at: string;
}

export interface AiBrainApplyResponse {
  job_id: string;
  project_id: string;
  action: "accept" | "reject" | "undo";
  status: string;
  timeline_version: number;
  can_undo: boolean;
  message: string;
  timeline_state: Record<string, unknown> | null;
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const aiEditBrainService = {
  getCapabilities: (token?: string | null) =>
    apiClient.get<AiBrainCapabilities>(API_ENDPOINTS.aiBrain.capabilities, {
      token: resolveToken(token),
    }),

  listProjectJobs: (projectId: string, token?: string | null) =>
    apiClient.get<AiBrainJob[]>(API_ENDPOINTS.aiBrain.projectHistory(projectId), {
      token: resolveToken(token),
    }),

  suggest: (
    payload: {
      project_id: string;
      command: string;
      object_key?: string;
      max_vision_frames?: number;
      aspect_ratio?: "16:9" | "9:16" | "1:1" | "4:5";
    },
    token?: string | null
  ) =>
    apiClient.post<{
      job_id: string;
      status: string;
      progress: number;
      stage_message: string;
      capabilities: AiBrainCapabilities;
    }>(API_ENDPOINTS.aiBrain.suggest, payload, { token: resolveToken(token) }),

  highlights: (
    payload: {
      project_id: string;
      command?: string;
      object_key?: string;
      max_highlights?: number;
      max_vision_frames?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<{
      job_id: string;
      status: string;
      progress: number;
      stage_message: string;
      capabilities: AiBrainCapabilities;
    }>(API_ENDPOINTS.aiBrain.highlights, payload, { token: resolveToken(token) }),

  shorts: (
    payload: {
      project_id: string;
      command?: string;
      object_key?: string;
      target_duration_sec?: number;
      platform?: "instagram_reels" | "youtube_shorts";
      aspect_ratio?: "16:9" | "9:16" | "1:1" | "4:5";
      max_clips?: number;
      max_vision_frames?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<{
      job_id: string;
      status: string;
      progress: number;
      stage_message: string;
      capabilities: AiBrainCapabilities;
    }>(API_ENDPOINTS.aiBrain.shorts, payload, { token: resolveToken(token) }),

  getJob: (jobId: string, token?: string | null) =>
    apiClient.get<AiBrainJob>(API_ENDPOINTS.aiBrain.detail(jobId), {
      token: resolveToken(token),
    }),

  applyDecision: (
    payload: {
      job_id: string;
      action: "accept" | "reject" | "undo";
      selected_operation_ids?: string[];
    },
    token?: string | null
  ) =>
    apiClient.post<AiBrainApplyResponse>(API_ENDPOINTS.aiBrain.apply, payload, {
      token: resolveToken(token),
    }),
};
