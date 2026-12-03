import type { ProjectAnalysisReport } from "@/services/analysis.service";
import type { BackendProject } from "@/services/projects.service";
import type { AspectRatio } from "@/types";
import type {
  AssistantProposal,
  LibraryCatalogItem,
  TimelineClip,
  TimelineDocument,
  TimelineTrack,
  TrackKind,
} from "./types";

export const DEFAULT_TRACKS: TimelineTrack[] = [
  {
    id: "trk-main",
    kind: "main",
    code: "V1",
    label: "Main footage",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#3B82F6",
  },
  {
    id: "trk-broll",
    kind: "broll",
    code: "V2",
    label: "B-roll",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#06B6D4",
  },
  {
    id: "trk-overlay",
    kind: "overlay",
    code: "V3",
    label: "Overlay",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#8B5CF6",
  },
  {
    id: "trk-text",
    kind: "text",
    code: "T1",
    label: "Text",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#F59E0B",
  },
  {
    id: "trk-captions",
    kind: "captions",
    code: "C1",
    label: "Captions",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#EC4899",
  },
  {
    id: "trk-music",
    kind: "music",
    code: "A1",
    label: "Music",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#10B981",
  },
  {
    id: "trk-voice",
    kind: "voice",
    code: "A2",
    label: "Voice",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#14B8A6",
  },
  {
    id: "trk-sfx",
    kind: "sfx",
    code: "A3",
    label: "Sound effects",
    visible: true,
    locked: false,
    muted: false,
    accentColor: "#8B5CF6",
  },
];

export const STUDIO_ASSET_CATALOG: LibraryCatalogItem[] = [
  {
    id: "broll-city-aerial",
    category: "broll",
    title: "Studio Workflow Cutaway",
    subtitle: "2.5s • 1080p B-roll",
    defaultTrack: "broll",
    durationSec: 2.5,
  },
  {
    id: "broll-ui-closeup",
    category: "broll",
    title: "Product Interface Macro",
    subtitle: "3.0s • Clean Cutaway",
    defaultTrack: "broll",
    durationSec: 3.0,
  },
  {
    id: "overlay-lens-flare",
    category: "broll",
    title: "Subtle Matte Grid Overlay",
    subtitle: "3.0s • V3 Layer",
    defaultTrack: "overlay",
    durationSec: 3.0,
  },
  {
    id: "music-ambient-pulse",
    category: "music",
    title: "Minimal Studio Underscore",
    subtitle: "10.0s • 110 BPM (-20 dB)",
    defaultTrack: "music",
    durationSec: 10.0,
  },
  {
    id: "music-cinematic-rise",
    category: "music",
    title: "Deep Synth Tension Bed",
    subtitle: "8.0s • 96 BPM",
    defaultTrack: "music",
    durationSec: 8.0,
  },
  {
    id: "sfx-whoosh",
    category: "sfx",
    title: "Clean Cut Whoosh",
    subtitle: "0.8s • Transition SFX",
    defaultTrack: "sfx",
    durationSec: 0.8,
  },
  {
    id: "sfx-ui-click",
    category: "sfx",
    title: "Tactile Callout Pop",
    subtitle: "0.5s • Accent SFX",
    defaultTrack: "sfx",
    durationSec: 0.5,
  },
  {
    id: "text-hero-title",
    category: "text",
    title: "Bold Lower-Third Headline",
    subtitle: "3.0s • Clean Slide-Up",
    defaultTrack: "text",
    durationSec: 3.0,
  },
  {
    id: "caption-auto-block",
    category: "captions",
    title: "Synced Dialogue Caption Block",
    subtitle: "2.5s • High-Contrast Subtitles",
    defaultTrack: "captions",
    durationSec: 2.5,
  },
  {
    id: "tr-cross-dissolve",
    category: "transitions",
    title: "Cross Dissolve",
    subtitle: "Apply 0.35s Transition In",
    defaultTrack: "main",
    durationSec: 0.35,
    transitionType: "Cross Dissolve",
  },
  {
    id: "tr-whip-pan",
    category: "transitions",
    title: "Whip Pan",
    subtitle: "Apply 0.25s High-Energy Cut",
    defaultTrack: "main",
    durationSec: 0.25,
    transitionType: "Whip Pan",
  },
  {
    id: "tr-j-cut",
    category: "transitions",
    title: "J-Cut Audio Lead",
    subtitle: "Apply 0.3s Smooth Bridge",
    defaultTrack: "main",
    durationSec: 0.3,
    transitionType: "J-Cut",
  },
  {
    id: "fx-cinematic-lut",
    category: "effects",
    title: "Filmic Rec.709 LUT",
    subtitle: "Warm highlights & crisp blacks",
    defaultTrack: "main",
    durationSec: 0,
    effectName: "Filmic Rec.709 LUT",
  },
  {
    id: "fx-film-grain",
    category: "effects",
    title: "Fine 35mm Grain",
    subtitle: "Subtle analog texture",
    defaultTrack: "main",
    durationSec: 0,
    effectName: "Fine 35mm Grain",
  },
  {
    id: "fx-denoise",
    category: "effects",
    title: "Audio Room Denoise",
    subtitle: "Suppress background hum",
    defaultTrack: "voice",
    durationSec: 0,
    effectName: "Audio Room Denoise",
  },
  {
    id: "ai-smart-callout",
    category: "ai_assets",
    title: "Reference Match Grade Layer",
    subtitle: "4.0s • Overlay Adjustment",
    defaultTrack: "overlay",
    durationSec: 4.0,
  },
];

export function formatTimecode(seconds: number, fps = 30): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe - Math.floor(safe)) * fps);
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(
    secs
  ).padStart(2, "0")}:${String(frames).padStart(2, "0")}`;
}

export function createClipDefaults(
  overrides: Partial<TimelineClip> & Pick<TimelineClip, "id" | "trackId" | "kind" | "title">
): TimelineClip {
  const duration = Math.max(0.25, overrides.durationSec ?? 3.0);
  return {
    startSec: 0,
    trimInSec: 0,
    sourceDurationSec: Math.max(duration, overrides.sourceDurationSec ?? duration),
    positionX: 0,
    positionY: 0,
    scale: 100,
    rotation: 0,
    speed: 1,
    volume: 100,
    noiseReduction: false,
    voiceClarity: false,
    color: {
      brightness: 100,
      contrast: 100,
      saturation: 100,
      warmth: 0,
      lutPreset: "Neutral Rec.709",
    },
    effects: [],
    transitionIn: { type: "None", durationSec: 0.3 },
    transitionOut: { type: "None", durationSec: 0.3 },
    ...overrides,
    durationSec: duration,
  };
}

export function trackIdForKind(kind: TrackKind, tracks: TimelineTrack[] = DEFAULT_TRACKS): string {
  return tracks.find((t) => t.kind === kind)?.id ?? "trk-main";
}

export function buildInitialTimeline(
  projectId: string,
  project: BackendProject | null,
  analysis: ProjectAnalysisReport | null
): TimelineDocument {
  const tracks = DEFAULT_TRACKS.map((t) => ({ ...t }));
  const clips: TimelineClip[] = [];

  const rawAssets = Array.isArray(project?.raw_assets) ? project.raw_assets : [];
  let cursor = 0;

  if (rawAssets.length > 0) {
    rawAssets.forEach((asset, index) => {
      const rec = asset as Record<string, unknown>;
      const dur = Math.max(1.5, Number(rec.duration_seconds ?? 4));
      const filename = String(rec.filename ?? `Main Clip ${index + 1}`);
      const objectKey = typeof rec.object_key === "string" ? rec.object_key : undefined;

      clips.push(
        createClipDefaults({
          id: `clip-main-${index + 1}`,
          trackId: "trk-main",
          kind: "main",
          title: filename,
          objectKey,
          startSec: Number(cursor.toFixed(2)),
          durationSec: dur,
          sourceDurationSec: dur,
        })
      );

      if (index === 0) {
        clips.push(
          createClipDefaults({
            id: `clip-voice-1`,
            trackId: "trk-voice",
            kind: "voice",
            title: `${filename} (Dialogue Stem)`,
            objectKey,
            startSec: 0,
            durationSec: dur,
            sourceDurationSec: dur,
          })
        );
      }
      cursor += dur;
    });
  } else {
    clips.push(
      createClipDefaults({
        id: "clip-main-1",
        trackId: "trk-main",
        kind: "main",
        title: `Scene 01 — ${project?.title ?? projectId}`,
        startSec: 0,
        durationSec: 4.5,
        sourceDurationSec: 8,
      }),
      createClipDefaults({
        id: "clip-main-2",
        trackId: "trk-main",
        kind: "main",
        title: "Scene 02 — Core Story Beat",
        startSec: 4.5,
        durationSec: 5.0,
        sourceDurationSec: 8,
      })
    );
    cursor = 9.5;
  }

  clips.push(
    createClipDefaults({
      id: "clip-broll-1",
      trackId: "trk-broll",
      kind: "broll",
      title: "Product Interface Cutaway",
      startSec: Math.min(1.2, Math.max(0.4, cursor * 0.2)),
      durationSec: 2.2,
    }),
    createClipDefaults({
      id: "clip-text-1",
      trackId: "trk-text",
      kind: "text",
      title: project?.title ? `${project.title} Title` : "GEN CUT AI Hero Title",
      subtitleText: project?.title ?? "Every Frame. Perfectly Crafted.",
      startSec: 0.25,
      durationSec: 2.5,
    }),
    createClipDefaults({
      id: "clip-cap-1",
      trackId: "trk-captions",
      kind: "captions",
      title: "Opening Hook Subtitles",
      subtitleText: "Every frame aligned to benchmark pacing.",
      startSec: 0.5,
      durationSec: Math.max(2.0, Math.min(4.0, cursor - 0.5)),
    }),
    createClipDefaults({
      id: "clip-music-1",
      trackId: "trk-music",
      kind: "music",
      title: "Studio Underscore Stem",
      startSec: 0,
      durationSec: Math.max(6.0, cursor),
      volume: 65,
    })
  );

  if (analysis?.editing_plan?.length && rawAssets.length === 0) {
    clips[0].title = analysis.editing_plan[0].source_clip;
  }

  const ratio: AspectRatio =
    project?.aspect_ratio === "9:16" ||
    project?.aspect_ratio === "1:1" ||
    project?.aspect_ratio === "4:5"
      ? project.aspect_ratio
      : "16:9";
  const res =
    project?.export_resolution === "720p" || project?.export_resolution === "4K"
      ? project.export_resolution
      : "1080p";

  return {
    settings: {
      title: project?.title ?? `Project ${projectId}`,
      aspectRatio: ratio,
      resolution: res,
      fps: project?.fps ?? 30,
      previewQuality: "Full",
      autoSaveEnabled: true,
    },
    tracks,
    clips,
    zoomPxPerSec: 68,
  };
}

export function getSequenceDuration(clips: TimelineClip[]): number {
  const maxEnd = clips.reduce((acc, c) => Math.max(acc, c.startSec + c.durationSec), 0);
  return Math.max(12, Math.ceil(maxEnd + 2));
}

export function splitClipInDocument(
  doc: TimelineDocument,
  clipId: string,
  playheadSec: number
): TimelineDocument | null {
  const target = doc.clips.find((c) => c.id === clipId);
  if (!target) return null;
  const track = doc.tracks.find((t) => t.id === target.trackId);
  if (track?.locked) return null;

  const minSlice = 0.2;
  if (
    playheadSec <= target.startSec + minSlice ||
    playheadSec >= target.startSec + target.durationSec - minSlice
  ) {
    return null;
  }

  const leftDuration = Number((playheadSec - target.startSec).toFixed(2));
  const rightDuration = Number((target.durationSec - leftDuration).toFixed(2));

  const leftClip: TimelineClip = {
    ...target,
    durationSec: leftDuration,
    title: `${target.title} (A)`,
  };
  const rightClip: TimelineClip = {
    ...target,
    id: `${target.id}-split-${Math.round(playheadSec * 100)}`,
    startSec: Number(playheadSec.toFixed(2)),
    durationSec: rightDuration,
    trimInSec: Number((target.trimInSec + leftDuration).toFixed(2)),
    title: `${target.title} (B)`,
  };

  return {
    ...doc,
    clips: doc.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c])),
  };
}

/**
 * Swap/reorder a clip earlier or later relative to sibling clips on the same track,
 * keeping sequential durations non-overlapping cleanly.
 */
export function reorderClipInDocument(
  doc: TimelineDocument,
  clipId: string,
  direction: "earlier" | "later"
): TimelineDocument | null {
  const target = doc.clips.find((c) => c.id === clipId);
  if (!target) return null;
  const track = doc.tracks.find((t) => t.id === target.trackId);
  if (track?.locked) return null;

  const trackClips = doc.clips
    .filter((c) => c.trackId === target.trackId)
    .sort((a, b) => a.startSec - b.startSec || a.id.localeCompare(b.id));

  const idx = trackClips.findIndex((c) => c.id === clipId);
  const swapIdx = direction === "earlier" ? idx - 1 : idx + 1;
  if (idx === -1 || swapIdx < 0 || swapIdx >= trackClips.length) return null;

  const first = trackClips[Math.min(idx, swapIdx)];
  const second = trackClips[Math.max(idx, swapIdx)];
  const gap = Math.max(0, Number((second.startSec - (first.startSec + first.durationSec)).toFixed(2)));
  const firstOrigStart = first.startSec;

  const nextSecondStart = firstOrigStart;
  const nextFirstStart = Number((firstOrigStart + second.durationSec + gap).toFixed(2));

  const nextClips = doc.clips.map((c) => {
    if (c.id === first.id) return { ...c, startSec: nextFirstStart };
    if (c.id === second.id) return { ...c, startSec: nextSecondStart };
    return c;
  });

  return { ...doc, clips: nextClips };
}

export function buildAssistantProposal(
  rawCommand: string,
  doc: TimelineDocument,
  selectedClipId: string | null,
  playheadSec: number,
  analysis: ProjectAnalysisReport | null
): AssistantProposal {
  const cmd = rawCommand.trim();
  const lower = cmd.toLowerCase();

  const targetClip =
    doc.clips.find((c) => c.id === selectedClipId) ??
    doc.clips.find(
      (c) =>
        c.kind === "main" &&
        playheadSec >= c.startSec &&
        playheadSec <= c.startSec + c.durationSec
    ) ??
    doc.clips.find((c) => c.kind === "main") ??
    doc.clips[0];

  const idSeed = `${cmd.length}_${Math.round(playheadSec * 10)}`;

  // 1. Destructive: Remove this scene
  if (lower.includes("remove this scene") || lower.includes("delete") || lower.includes("cut this")) {
    const clipToDelete = targetClip;
    if (!clipToDelete) {
      return {
        id: `prop-${idSeed}`,
        command: cmd,
        summary: "No active scene found to remove.",
        destructive: true,
        changes: ["Timeline contains no matching clip under playhead or selection."],
        targetDescription: "None",
        nextDocument: doc,
      };
    }
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: `Remove "${clipToDelete.title}" (${clipToDelete.startSec.toFixed(1)}s – ${(
        clipToDelete.startSec + clipToDelete.durationSec
      ).toFixed(1)}s) from the timeline.`,
      destructive: true,
      changes: [
        `Delete clip "${clipToDelete.title}" from track ${clipToDelete.kind}`,
        "Preserve surrounding track alignment (non-destructive undo available)",
      ],
      targetDescription: clipToDelete.title,
      nextDocument: {
        ...doc,
        clips: doc.clips.filter((c) => c.id !== clipToDelete.id),
      },
    };
  }

  // 2. Add B-roll here
  if (lower.includes("b-roll") || lower.includes("broll")) {
    const newBroll = createClipDefaults({
      id: `clip-ai-broll-${Math.round(playheadSec * 100)}-${doc.clips.length + 1}`,
      trackId: trackIdForKind("broll", doc.tracks),
      kind: "broll",
      title: "AI B-Roll Cutaway",
      startSec: Number(Math.max(0, playheadSec).toFixed(2)),
      durationSec: 2.5,
      transitionIn: { type: "Cross Dissolve", durationSec: 0.25 },
      transitionOut: { type: "Cross Dissolve", durationSec: 0.25 },
    });
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: `Insert a 2.5s B-roll cutaway clip on track V2 at ${playheadSec.toFixed(2)}s.`,
      destructive: false,
      changes: [
        `Add "${newBroll.title}" at ${newBroll.startSec}s on V2 B-roll`,
        "Attach 0.25s Cross Dissolve In & Out",
      ],
      targetDescription: `Playhead @ ${playheadSec.toFixed(2)}s`,
      nextDocument: {
        ...doc,
        clips: [...doc.clips, newBroll],
      },
    };
  }

  // 3. Remove background noise
  if (lower.includes("noise") || lower.includes("denoise") || lower.includes("hum")) {
    const nextClips = doc.clips.map((c) =>
      c.kind === "voice" || c.kind === "main" || c.id === targetClip?.id
        ? {
            ...c,
            noiseReduction: true,
            effects: Array.from(new Set([...c.effects, "Audio Room Denoise"])),
          }
        : c
    );
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: "Enable background noise suppression across dialogue & main footage clips.",
      destructive: false,
      changes: [
        "Set noiseReduction = true on Voice & Main clips",
        'Append effect tag "Audio Room Denoise"',
      ],
      targetDescription: "Voice + Main footage tracks",
      nextDocument: { ...doc, clips: nextClips },
    };
  }

  // 4. Make the voice clearer
  if (lower.includes("voice") || lower.includes("clear") || lower.includes("dialogue")) {
    const nextClips = doc.clips.map((c) =>
      c.kind === "voice" || c.kind === "main"
        ? {
            ...c,
            voiceClarity: true,
            noiseReduction: true,
            volume: Math.min(150, Math.max(c.volume, 118)),
            effects: Array.from(new Set([...c.effects, "Dialogue EQ + Compression"])),
          }
        : c.kind === "music"
          ? { ...c, volume: Math.min(c.volume, 45) }
          : c
    );
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: "Boost vocal presence (-14 LUFS target) and duck background music to 45%.",
      destructive: false,
      changes: [
        "Enable voiceClarity & boost dialogue clips to 118%",
        "Duck A1 Music track clips to 45% volume",
      ],
      targetDescription: "A2 Voice + A1 Music",
      nextDocument: { ...doc, clips: nextClips },
    };
  }

  // 5. Add subtitles
  if (lower.includes("subtitle") || lower.includes("caption")) {
    const start = Number(Math.max(0, playheadSec).toFixed(2));
    const newSub = createClipDefaults({
      id: `clip-ai-sub-${Math.round(playheadSec * 100)}-${doc.clips.length + 1}`,
      trackId: trackIdForKind("captions", doc.tracks),
      kind: "captions",
      title: `Subtitles @ ${start}s`,
      subtitleText: "Crystal-clear dialogue synced to visual pacing.",
      startSec: start,
      durationSec: 3.0,
    });
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: `Add synced caption block on track C1 at ${start}s.`,
      destructive: false,
      changes: [
        `Insert caption clip "${newSub.title}" at ${start}s (3.0s duration)`,
        'Set subtitle text: "Crystal-clear dialogue synced to visual pacing."',
      ],
      targetDescription: "C1 Captions track",
      nextDocument: { ...doc, clips: [...doc.clips, newSub] },
    };
  }

  // 6. Match the reference style
  if (lower.includes("reference") || lower.includes("match")) {
    const targetLut = analysis?.reference_analysis?.color_grading?.profile ?? "Reference Match LUT";
    const nextClips = doc.clips.map((c) =>
      c.kind === "main" || c.kind === "broll"
        ? {
            ...c,
            color: {
              ...c.color,
              contrast: 112,
              saturation: 108,
              warmth: 6,
              lutPreset: targetLut,
            },
            transitionIn:
              c.startSec > 0 ? { type: "J-Cut" as const, durationSec: 0.25 } : c.transitionIn,
            effects: Array.from(new Set([...c.effects, "Reference Pacing Match"])),
          }
        : c
    );
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: `Align color grade (${targetLut}) and J-Cut transitions to reference video profile.`,
      destructive: false,
      changes: [
        `Apply "${targetLut}" (Contrast 112%, Saturation 108%) across video clips`,
        "Set J-Cut 0.25s transitions between sequential scenes",
      ],
      targetDescription: "All Main & B-roll video clips",
      nextDocument: { ...doc, clips: nextClips },
    };
  }

  // 7. Default / Make this scene cinematic
  const nextClips = doc.clips.map((c) =>
    c.id === targetClip?.id
      ? {
          ...c,
          scale: Math.max(c.scale, 106),
          color: {
            ...c.color,
            contrast: 118,
            saturation: 94,
            warmth: 12,
            lutPreset: "Cinematic Teal & Amber",
          },
          effects: Array.from(new Set([...c.effects, "Cinematic LUT", "2.39 Widescreen Matte"])),
          transitionIn: { type: "Cross Dissolve" as const, durationSec: 0.4 },
        }
      : c
  );

  return {
    id: `prop-${idSeed}`,
    command: cmd,
    summary: `Apply cinematic grade & subtle 106% push-in to "${targetClip?.title ?? "active clip"}".`,
    destructive: false,
    changes: [
      `Set Color LUT "Cinematic Teal & Amber" (Contrast 118%, Warmth +12)`,
      "Add slow 106% scale framing & 0.4s Cross Dissolve In",
    ],
    targetDescription: targetClip?.title ?? "Selected scene",
    nextDocument: { ...doc, clips: nextClips },
  };
}
