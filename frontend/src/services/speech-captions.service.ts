import { env } from "@/lib/env";
import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export type CaptionPresetName =
  | "Modern"
  | "Bold"
  | "Minimal"
  | "Karaoke"
  | "Word-by-word"
  | "Professional";

export type CaptionAnimationName =
  | "none"
  | "fade"
  | "pop"
  | "typewriter"
  | "karaoke-sweep";

export interface Step9cCaptionStyle {
  preset: CaptionPresetName;
  mode: "sentence" | "word" | "word-by-word" | "karaoke";
  font_family: string;
  font_size: number;
  text_color: string;
  background_color: string;
  position: "bottom" | "middle" | "top";
  stroke_color: string;
  stroke_width: number;
  shadow: string;
  animation: CaptionAnimationName;
}

export const CAPTION_PRESETS: Record<CaptionPresetName, Step9cCaptionStyle> = {
  Modern: {
    preset: "Modern",
    mode: "sentence",
    font_family: "Inter",
    font_size: 22,
    text_color: "#FFFFFF",
    background_color: "rgba(9, 10, 15, 0.82)",
    position: "bottom",
    stroke_color: "#000000",
    stroke_width: 0,
    shadow: "0 2px 8px rgba(0, 0, 0, 0.7)",
    animation: "fade",
  },
  Bold: {
    preset: "Bold",
    mode: "sentence",
    font_family: "Impact",
    font_size: 28,
    text_color: "#FACC15",
    background_color: "rgba(0, 0, 0, 0.45)",
    position: "middle",
    stroke_color: "#000000",
    stroke_width: 2,
    shadow: "0 4px 12px rgba(0, 0, 0, 0.9)",
    animation: "pop",
  },
  Minimal: {
    preset: "Minimal",
    mode: "sentence",
    font_family: "Inter",
    font_size: 18,
    text_color: "#F8FAFC",
    background_color: "transparent",
    position: "bottom",
    stroke_color: "#000000",
    stroke_width: 1,
    shadow: "0 1px 4px rgba(0, 0, 0, 0.8)",
    animation: "none",
  },
  Karaoke: {
    preset: "Karaoke",
    mode: "karaoke",
    font_family: "Inter",
    font_size: 24,
    text_color: "#4B4DFF",
    background_color: "rgba(11, 13, 20, 0.85)",
    position: "bottom",
    stroke_color: "#FFFFFF",
    stroke_width: 0,
    shadow: "0 2px 10px rgba(0, 0, 0, 0.7)",
    animation: "karaoke-sweep",
  },
  "Word-by-word": {
    preset: "Word-by-word",
    mode: "word-by-word",
    font_family: "JetBrains Mono",
    font_size: 26,
    text_color: "#34D399",
    background_color: "rgba(9, 10, 15, 0.88)",
    position: "middle",
    stroke_color: "#000000",
    stroke_width: 2,
    shadow: "0 3px 10px rgba(0, 0, 0, 0.85)",
    animation: "pop",
  },
  Professional: {
    preset: "Professional",
    mode: "sentence",
    font_family: "Inter",
    font_size: 20,
    text_color: "#FFFFFF",
    background_color: "rgba(16, 18, 26, 0.9)",
    position: "bottom",
    stroke_color: "#000000",
    stroke_width: 0,
    shadow: "0 2px 6px rgba(0, 0, 0, 0.55)",
    animation: "fade",
  },
};

export interface Step9cWord {
  word: string;
  start: number;
  end: number;
  probability?: number;
}

export interface Step9cSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  language?: string;
  words?: Step9cWord[];
}

export interface Step9cTranscriptionJob {
  id: string;
  owner_id: string;
  project_id: string | null;
  ai_job_id: string | null;
  object_key: string;
  requested_language: "auto" | "en" | "ta";
  detected_language: string | null;
  language_probability: number | null;
  model_name: string;
  model_limitations: string;
  status: "queued" | "processing" | "completed" | "failed" | string;
  progress: number;
  stage_message: string;
  error_message: string | null;
  segments: Step9cSegment[];
  caption_style: Step9cCaptionStyle;
}

export interface Step9cSilenceDetectResponse {
  analysis_id: string;
  detector: string;
  threshold: number;
  min_silence_ms: number;
  duration_seconds: number;
  speech_intervals: Array<{ start: number; end: number; duration: number }>;
  pause_intervals: Array<{ start: number; end: number; duration: number }>;
  silence_intervals: Array<{ start: number; end: number; duration: number }>;
  acoustic_silence_intervals?: Array<{ start: number; end: number; duration: number }>;
  keep_segments: Array<{ start: number; end: number; duration?: number }>;
}

export interface Step9cSilencePreviewResponse {
  preview_object_key: string;
  original_duration_seconds: number;
  trimmed_duration_seconds: number;
  saved_seconds: number;
}

function resolveToken(token?: string | null): string | undefined {
  return token && token !== "dev-mock-token" ? token : undefined;
}

export const speechCaptionsService = {
  startTranscription: (
    payload: { object_key: string; project_id?: string; language: "auto" | "en" | "ta" },
    token?: string | null
  ) =>
    apiClient.post<{
      job_id: string;
      ai_job_id: string | null;
      status: string;
      progress: number;
      stage_message: string;
    }>(API_ENDPOINTS.transcription.start, payload, { token: resolveToken(token) }),

  getTranscription: (jobId: string, token?: string | null) =>
    apiClient.get<Step9cTranscriptionJob>(API_ENDPOINTS.transcription.detail(jobId), {
      token: resolveToken(token),
    }),

  updateSegments: (
    jobId: string,
    payload: { segments: Step9cSegment[]; caption_style: Step9cCaptionStyle },
    token?: string | null
  ) =>
    apiClient.put<{
      job_id: string;
      segments: Step9cSegment[];
      caption_style: Step9cCaptionStyle;
    }>(API_ENDPOINTS.transcription.segments(jobId), payload, {
      token: resolveToken(token),
    }),

  importSubtitles: (jobId: string, content: string, token?: string | null) =>
    apiClient.post<{
      job_id: string;
      segments: Step9cSegment[];
      caption_style: Step9cCaptionStyle;
    }>(
      API_ENDPOINTS.transcription.importSubtitles(jobId),
      { content },
      { token: resolveToken(token) }
    ),

  exportSubtitles: async (
    jobId: string,
    format: "srt" | "vtt",
    mode: string,
    token?: string | null
  ): Promise<string> => {
    const base = env.apiUrl.replace(/\/+$/, "");
    const t = resolveToken(token);
    const resp = await fetch(
      `${base}${API_ENDPOINTS.transcription.exportSubtitles(jobId)}`,
      {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          ...(t ? { Authorization: `Bearer ${t}` } : {}),
        },
        body: JSON.stringify({ format, mode }),
      }
    );
    if (!resp.ok) {
      throw new Error(`Subtitle export failed (${resp.status})`);
    }
    return resp.text();
  },

  detectSilenceVad: (
    payload: {
      object_key: string;
      project_id?: string;
      vad_threshold?: number;
      min_silence_ms?: number;
    },
    token?: string | null
  ) =>
    apiClient.post<Step9cSilenceDetectResponse>(API_ENDPOINTS.silence.detect, payload, {
      token: resolveToken(token),
    }),

  previewSilenceRemoval: (
    payload: {
      object_key: string;
      project_id?: string;
      keep_segments: Array<{ start: number; end: number }>;
    },
    token?: string | null
  ) =>
    apiClient.post<Step9cSilencePreviewResponse>(API_ENDPOINTS.silence.preview, payload, {
      token: resolveToken(token),
    }),
};
