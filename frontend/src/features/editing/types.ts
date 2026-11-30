import type { AspectRatio } from "@/types";

export type TrackKind =
  | "main"
  | "broll"
  | "overlay"
  | "text"
  | "captions"
  | "music"
  | "voice"
  | "sfx";

export type TransitionType =
  | "None"
  | "Cross Dissolve"
  | "Whip Pan"
  | "J-Cut"
  | "Dip to Black";

export type LeftSidebarCategory =
  | "media"
  | "broll"
  | "ai_assistant"
  | "captions"
  | "scenes"
  | "audio"
  | "effects"
  | "transitions"
  | "export";

export type CatalogItemCategory =
  | "media"
  | "broll"
  | "music"
  | "sfx"
  | "text"
  | "captions"
  | "transitions"
  | "effects"
  | "ai_assets";

export type ExportQualityPreset = "standard" | "high" | "master";

export type PreviewResolution = "Full" | "1/2" | "1/4";

export interface ClipColorSettings {
  brightness: number; // 50..150 (default 100)
  contrast: number; // 50..150 (default 100)
  saturation: number; // 0..200 (default 100)
  warmth: number; // -50..50 (default 0)
  lutPreset: string;
}

export interface TimelineClip {
  id: string;
  trackId: string;
  kind: TrackKind;
  title: string;
  objectKey?: string;
  subtitleText?: string;
  startSec: number;
  durationSec: number;
  trimInSec: number;
  sourceDurationSec: number;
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
  color: ClipColorSettings;
  effects: string[];
  transitionIn: {
    type: TransitionType;
    durationSec: number;
  };
  transitionOut: {
    type: TransitionType;
    durationSec: number;
  };
}

export interface TimelineTrack {
  id: string;
  kind: TrackKind;
  code: string;
  label: string;
  visible: boolean;
  locked: boolean;
  muted: boolean;
  accentColor: string;
}

export interface SequenceSettings {
  title: string;
  aspectRatio: AspectRatio;
  resolution: "720p" | "1080p" | "4K";
  fps: number;
  previewQuality: PreviewResolution;
  autoSaveEnabled: boolean;
}

export interface TimelineDocument {
  settings: SequenceSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  zoomPxPerSec: number;
}

export interface AssistantProposal {
  id: string;
  command: string;
  summary: string;
  destructive: boolean;
  changes: string[];
  targetDescription: string;
  nextDocument: TimelineDocument;
}

export interface LibraryCatalogItem {
  id: string;
  category: CatalogItemCategory;
  title: string;
  subtitle: string;
  defaultTrack: TrackKind;
  durationSec: number;
  objectKey?: string;
  effectName?: string;
  transitionType?: TransitionType;
}
