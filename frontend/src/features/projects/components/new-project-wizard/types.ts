import type { ReferenceAnalysisResult } from "@/services/uploads.service";
import type { AspectRatio } from "@/types";

export const WIZARD_STEPS = [
  { id: 1, label: "Project Details" },
  { id: 2, label: "RAW Footage" },
  { id: 3, label: "Reference Video" },
  { id: 4, label: "Instructions" },
  { id: 5, label: "Editing Style" },
  { id: 6, label: "Export Settings" },
  { id: 7, label: "Confirmation" },
] as const;

export const PROJECT_CATEGORIES = [
  "YouTube",
  "Reels / Shorts",
  "Commercial",
  "Documentary",
  "Podcast",
  "Corporate",
  "Wedding",
  "Gaming",
  "Travel",
  "Other",
] as const;

export const EDITING_STYLES = [
  { id: "Cinematic", summary: "Measured cuts, filmic color, atmospheric pacing" },
  { id: "Documentary", summary: "Narrative A-roll focus with contextual B-roll" },
  { id: "YouTube", summary: "Retention-driven hook, crisp jump cuts, callouts" },
  { id: "Reels", summary: "Fast 9:16 cuts, tight dead-air removal, high energy" },
  { id: "Wedding", summary: "Emotional slow-motion highlights and clean music sync" },
  { id: "Podcast", summary: "Speaker-switch cuts, clean dialogue -14 LUFS" },
  { id: "Corporate", summary: "Clean brand framing, balanced audio, structured flow" },
  { id: "Gaming", summary: "Rapid highlight cuts, impact zoom, sync transitions" },
  { id: "Travel", summary: "Rhythmic montage cuts matched to beat cadence" },
  { id: "Custom", summary: "Define custom pacing and visual rules manually" },
] as const;

export const REQUIRED_EFFECTS_OPTIONS = [
  "Crossfades & J-Cuts",
  "Dynamic Zoom Punch-Ins",
  "Speed Ramps",
  "Lower-Third Titles",
  "Film LUT Color Grade",
  "Audio De-Reverb & Ducking",
] as const;

export interface RawAssetEntry {
  localId: string;
  filename: string;
  sizeBytes: number;
  durationSeconds: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  thumbnailDataUrl: string | null;
  progress: number;
  status: "uploading" | "uploaded" | "error";
  errorMessage?: string;
  objectKey?: string;
  storageDriver?: string;
}

export interface ReferenceAssetEntry {
  filename: string;
  sizeBytes: number;
  previewUrl: string;
  progress: number;
  status: "uploading" | "uploaded" | "error";
  errorMessage?: string;
  objectKey?: string;
  analysis?: ReferenceAnalysisResult | null;
  analyzing?: boolean;
  analysisError?: string | null;
}

export interface ProjectWizardState {
  title: string;
  description: string;
  category: string;
  rawAssets: RawAssetEntry[];
  referenceAsset: ReferenceAssetEntry | null;
  prompt: string;
  preferences: {
    removeSilences: boolean;
    trimFillerWords: boolean;
    autoBrollPlacement: boolean;
    noiseRemoval: boolean;
  };
  requiredEffects: string[];
  musicPreference: string;
  subtitlePreference: string;
  editingStyle: string;
  customStyleNotes: string;
  aspectRatio: AspectRatio;
  resolution: "720p" | "1080p" | "4K";
  fps: 24 | 30 | 60;
}
