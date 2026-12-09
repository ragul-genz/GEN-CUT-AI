import type { ProjectAnalysisReport } from "@/services/analysis.service";
import type { AspectRatio } from "@/types";
import type {
  AssistantProposal,
  TimelineClip,
  TimelineDocument,
  TrackKind,
  TransitionType,
} from "./types";
import { createClipDefaults, trackIdForKind } from "./timeline-utils";

export type AtomicEditAction =
  | { type: "split_clip"; targetClipId?: string; atSec: number }
  | { type: "cut_range"; startSec: number; endSec: number; trackKind?: TrackKind }
  | { type: "delete_clip"; targetClipId?: string; trackKind?: TrackKind }
  | { type: "trim_clip"; targetClipId?: string; trimStartDelta?: number; trimEndDelta?: number }
  | { type: "move_clip"; targetClipId?: string; startSec: number }
  | { type: "set_speed"; targetClipId?: string; speed: number }
  | {
      type: "set_transform";
      targetClipId?: string;
      scale?: number;
      positionX?: number;
      positionY?: number;
      rotation?: number;
    }
  | {
      type: "set_color";
      targetClipId?: string;
      applyToAllVideo?: boolean;
      brightness?: number;
      contrast?: number;
      saturation?: number;
      warmth?: number;
      lutPreset?: string;
      effectTag?: string;
    }
  | {
      type: "set_audio";
      targetClipId?: string;
      trackKind?: TrackKind;
      volume?: number;
      noiseReduction?: boolean;
      voiceClarity?: boolean;
      fadeInSec?: number;
      fadeOutSec?: number;
      effectTag?: string;
    }
  | {
      type: "set_transition";
      targetClipId?: string;
      transitionIn?: TransitionType;
      transitionOut?: TransitionType;
      durationSec?: number;
    }
  | { type: "set_aspect_ratio"; aspectRatio: AspectRatio }
  | { type: "add_text"; text: string; startSec: number; durationSec?: number }
  | { type: "add_broll"; title?: string; startSec: number; durationSec?: number }
  | { type: "add_captions"; startSec: number; text?: string }
  | { type: "remove_silences" }
  | { type: "pro_clean_edit" };

export interface LocalOllamaStatus {
  connected: boolean;
  model: string | null;
  models: string[];
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function parseTimeToken(raw: string): number | null {
  const s = raw.trim().toLowerCase();
  const mmss = /^(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/.exec(s);
  if (mmss) {
    return Number(mmss[1]) * 60 + Number(mmss[2]);
  }
  const secMatch = /^(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)?$/.exec(s);
  if (secMatch) {
    return Number(secMatch[1]);
  }
  return null;
}

function resolveTargetClip(
  doc: TimelineDocument,
  targetClipId: string | null | undefined,
  playheadSec: number,
  preferredKind?: TrackKind
): TimelineClip | undefined {
  if (targetClipId) {
    const exact = doc.clips.find((c) => c.id === targetClipId);
    if (exact && (!preferredKind || exact.kind === preferredKind)) return exact;
  }
  if (preferredKind) {
    const underPlayhead = doc.clips.find(
      (c) =>
        c.kind === preferredKind &&
        playheadSec >= c.startSec &&
        playheadSec <= c.startSec + c.durationSec
    );
    if (underPlayhead) return underPlayhead;
    const firstKind = doc.clips.find((c) => c.kind === preferredKind);
    if (firstKind) return firstKind;
  }
  return (
    doc.clips.find(
      (c) =>
        c.kind === "main" &&
        playheadSec >= c.startSec &&
        playheadSec <= c.startSec + c.durationSec
    ) ??
    doc.clips.find((c) => c.kind === "main") ??
    doc.clips[0]
  );
}

/**
 * Executes a validated sequence of atomic NLE actions non-destructively against a TimelineDocument.
 */
export function executeAtomicActions(
  doc: TimelineDocument,
  actions: AtomicEditAction[],
  selectedClipId: string | null,
  playheadSec: number,
  analysis: ProjectAnalysisReport | null
): {
  nextDocument: TimelineDocument;
  changes: string[];
  destructive: boolean;
  targetDescription: string;
} {
  let current: TimelineDocument = {
    ...doc,
    settings: { ...doc.settings },
    tracks: [...doc.tracks],
    clips: doc.clips.map((c) => ({
      ...c,
      color: { ...c.color },
      effects: [...c.effects],
      transitionIn: { ...c.transitionIn },
      transitionOut: { ...c.transitionOut },
    })),
  };

  const changes: string[] = [];
  let destructive = false;
  const targets = new Set<string>();

  for (const action of actions) {
    switch (action.type) {
      case "split_clip": {
        const at = round2(Math.max(0, action.atSec));
        const clip =
          (action.targetClipId && current.clips.find((c) => c.id === action.targetClipId)) ??
          current.clips.find(
            (c) => c.kind === "main" && at > c.startSec + 0.05 && at < c.startSec + c.durationSec - 0.05
          ) ??
          current.clips.find(
            (c) => at > c.startSec + 0.05 && at < c.startSec + c.durationSec - 0.05
          );
        if (!clip) {
          changes.push(`No clip spans ${at}s to split.`);
          break;
        }
        const leftDur = round2(at - clip.startSec);
        const rightDur = round2(clip.startSec + clip.durationSec - at);
        if (leftDur < 0.1 || rightDur < 0.1) {
          changes.push(`Split point ${at}s is too close to "${clip.title}" edge.`);
          break;
        }
        const leftClip: TimelineClip = {
          ...clip,
          durationSec: leftDur,
        };
        const rightClip: TimelineClip = {
          ...clip,
          id: `${clip.id}-part2-${Math.round(at * 100)}`,
          title: `${clip.title} (Part 2)`,
          startSec: at,
          trimInSec: round2(clip.trimInSec + leftDur * clip.speed),
          durationSec: rightDur,
        };
        current.clips = current.clips.flatMap((c) => (c.id === clip.id ? [leftClip, rightClip] : [c]));
        targets.add(clip.title);
        changes.push(`Split "${clip.title}" at ${at}s into ${leftDur}s + ${rightDur}s`);
        break;
      }

      case "cut_range": {
        const s = round2(Math.max(0, Math.min(action.startSec, action.endSec)));
        const e = round2(Math.max(action.startSec, action.endSec));
        if (e - s < 0.1) break;
        destructive = true;
        const cutLen = round2(e - s);
        const nextClips: TimelineClip[] = [];
        for (const c of current.clips) {
          if (action.trackKind && c.kind !== action.trackKind) {
            nextClips.push(c);
            continue;
          }
          const cStart = c.startSec;
          const cEnd = c.startSec + c.durationSec;
          if (cEnd <= s) {
            nextClips.push(c);
          } else if (cStart >= e) {
            nextClips.push({ ...c, startSec: round2(cStart - cutLen) });
          } else {
            if (cStart < s - 0.05) {
              nextClips.push({
                ...c,
                durationSec: round2(s - cStart),
              });
            }
            if (cEnd > e + 0.05) {
              const trimOffset = round2((e - cStart) * c.speed);
              nextClips.push({
                ...c,
                id: `${c.id}-after-${Math.round(e * 100)}`,
                startSec: s,
                trimInSec: round2(c.trimInSec + Math.max(0, trimOffset)),
                durationSec: round2(cEnd - e),
              });
            }
          }
        }
        current.clips = nextClips;
        targets.add(`${s}s–${e}s`);
        changes.push(`Cut range ${s}s – ${e}s (${cutLen}s removed) and ripple-closed gap`);
        break;
      }

      case "delete_clip": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec, action.trackKind);
        if (!clip) break;
        destructive = true;
        current.clips = current.clips.filter((c) => c.id !== clip.id);
        targets.add(clip.title);
        changes.push(`Delete "${clip.title}" (${clip.startSec.toFixed(1)}s–${(clip.startSec + clip.durationSec).toFixed(1)}s)`);
        break;
      }

      case "trim_clip": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec);
        if (!clip) break;
        const startD = action.trimStartDelta ?? 0;
        const endD = action.trimEndDelta ?? 0;
        const nextDur = round2(Math.max(0.25, clip.durationSec - startD - endD));
        current.clips = current.clips.map((c) =>
          c.id === clip.id
            ? {
                ...c,
                startSec: round2(Math.max(0, c.startSec + startD)),
                trimInSec: round2(Math.max(0, c.trimInSec + startD * c.speed)),
                durationSec: nextDur,
              }
            : c
        );
        targets.add(clip.title);
        changes.push(`Trim "${clip.title}" to ${nextDur}s`);
        break;
      }

      case "move_clip": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec);
        if (!clip) break;
        const nextStart = round2(Math.max(0, action.startSec));
        current.clips = current.clips.map((c) => (c.id === clip.id ? { ...c, startSec: nextStart } : c));
        targets.add(clip.title);
        changes.push(`Move "${clip.title}" to ${nextStart}s`);
        break;
      }

      case "set_speed": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec, "main");
        if (!clip) break;
        const nextSpeed = clamp(Number(action.speed.toFixed(2)), 0.25, 4.0);
        const ratio = clip.speed / nextSpeed;
        const nextDur = round2(Math.max(0.25, clip.durationSec * ratio));
        current.clips = current.clips.map((c) =>
          c.id === clip.id ? { ...c, speed: nextSpeed, durationSec: nextDur } : c
        );
        targets.add(clip.title);
        changes.push(`Set "${clip.title}" speed to ${nextSpeed}x (${nextDur}s duration)`);
        break;
      }

      case "set_transform": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec, "main");
        if (!clip) break;
        current.clips = current.clips.map((c) =>
          c.id === clip.id
            ? {
                ...c,
                scale: action.scale !== undefined ? clamp(Math.round(action.scale), 25, 300) : c.scale,
                positionX: action.positionX !== undefined ? clamp(Math.round(action.positionX), -600, 600) : c.positionX,
                positionY: action.positionY !== undefined ? clamp(Math.round(action.positionY), -600, 600) : c.positionY,
                rotation: action.rotation !== undefined ? Math.round(action.rotation) % 360 : c.rotation,
              }
            : c
        );
        targets.add(clip.title);
        const parts: string[] = [];
        if (action.scale !== undefined) parts.push(`Scale ${Math.round(action.scale)}%`);
        if (action.rotation !== undefined) parts.push(`Rotate ${Math.round(action.rotation)}°`);
        if (action.positionX !== undefined || action.positionY !== undefined) {
          parts.push(`Position (${action.positionX ?? clip.positionX}, ${action.positionY ?? clip.positionY})`);
        }
        changes.push(`Transform "${clip.title}": ${parts.join(", ")}`);
        break;
      }

      case "set_color": {
        const applyAll = Boolean(action.applyToAllVideo);
        const target = applyAll ? null : resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec, "main");
        current.clips = current.clips.map((c) => {
          const match = applyAll ? c.kind === "main" || c.kind === "broll" : c.id === target?.id;
          if (!match) return c;
          return {
            ...c,
            color: {
              brightness: action.brightness !== undefined ? clamp(action.brightness, 50, 150) : c.color.brightness,
              contrast: action.contrast !== undefined ? clamp(action.contrast, 50, 150) : c.color.contrast,
              saturation: action.saturation !== undefined ? clamp(action.saturation, 0, 200) : c.color.saturation,
              warmth: action.warmth !== undefined ? clamp(action.warmth, -50, 50) : c.color.warmth,
              lutPreset: action.lutPreset ?? c.color.lutPreset,
            },
            effects: action.effectTag ? Array.from(new Set([...c.effects, action.effectTag])) : c.effects,
          };
        });
        targets.add(applyAll ? "All Video Clips" : target?.title ?? "Active Clip");
        changes.push(
          `Color grade (${action.lutPreset ?? "Custom"}): Brightness ${action.brightness ?? "keep"}, Contrast ${action.contrast ?? "keep"}, Saturation ${action.saturation ?? "keep"}`
        );
        break;
      }

      case "set_audio": {
        const trackKind = action.trackKind;
        const target = trackKind ? null : resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec);
        let touched = 0;
        current.clips = current.clips.map((c) => {
          const match = trackKind ? c.kind === trackKind : c.id === target?.id;
          if (!match) return c;
          touched += 1;
          return {
            ...c,
            volume: action.volume !== undefined ? clamp(Math.round(action.volume), 0, 200) : c.volume,
            noiseReduction: action.noiseReduction !== undefined ? action.noiseReduction : c.noiseReduction,
            voiceClarity: action.voiceClarity !== undefined ? action.voiceClarity : c.voiceClarity,
            fadeInSec: action.fadeInSec !== undefined ? clamp(round2(action.fadeInSec), 0, 5) : c.fadeInSec,
            fadeOutSec: action.fadeOutSec !== undefined ? clamp(round2(action.fadeOutSec), 0, 5) : c.fadeOutSec,
            effects: action.effectTag ? Array.from(new Set([...c.effects, action.effectTag])) : c.effects,
          };
        });
        if (touched > 0) {
          targets.add(trackKind ? `${trackKind} track` : target?.title ?? "Clip");
          const details: string[] = [];
          if (action.volume !== undefined) details.push(`Volume ${Math.round(action.volume)}%`);
          if (action.noiseReduction) details.push("Denoise ON");
          if (action.voiceClarity) details.push("Voice Clarity ON");
          if (action.fadeInSec !== undefined) details.push(`Fade In ${action.fadeInSec}s`);
          if (action.fadeOutSec !== undefined) details.push(`Fade Out ${action.fadeOutSec}s`);
          changes.push(`Audio (${trackKind ?? target?.title}): ${details.join(", ")}`);
        }
        break;
      }

      case "set_transition": {
        const clip = resolveTargetClip(current, action.targetClipId ?? selectedClipId, playheadSec, "main");
        if (!clip) break;
        const dur = clamp(round2(action.durationSec ?? 0.35), 0.1, 2.0);
        current.clips = current.clips.map((c) =>
          c.id === clip.id
            ? {
                ...c,
                transitionIn: action.transitionIn ? { type: action.transitionIn, durationSec: dur } : c.transitionIn,
                transitionOut: action.transitionOut ? { type: action.transitionOut, durationSec: dur } : c.transitionOut,
              }
            : c
        );
        targets.add(clip.title);
        changes.push(
          `Apply ${action.transitionIn ?? action.transitionOut ?? "Cross Dissolve"} (${dur}s) on "${clip.title}"`
        );
        break;
      }

      case "set_aspect_ratio": {
        current.settings.aspectRatio = action.aspectRatio;
        targets.add(`Sequence (${action.aspectRatio})`);
        changes.push(`Switch sequence aspect ratio to ${action.aspectRatio}`);
        break;
      }

      case "add_text": {
        const start = round2(Math.max(0, action.startSec));
        const dur = round2(clamp(action.durationSec ?? 3.0, 0.5, 15));
        const textClip = createClipDefaults({
          id: `clip-ai-txt-${Math.round(start * 100)}-${current.clips.length + 1}`,
          trackId: trackIdForKind("text", current.tracks),
          kind: "text",
          title: action.text.slice(0, 32),
          subtitleText: action.text,
          startSec: start,
          durationSec: dur,
        });
        current.clips.push(textClip);
        targets.add("T1 Text");
        changes.push(`Add text overlay "${action.text}" on T1 at ${start}s (${dur}s)`);
        break;
      }

      case "add_broll": {
        const start = round2(Math.max(0, action.startSec));
        const dur = round2(clamp(action.durationSec ?? 2.5, 0.5, 12));
        const brollClip = createClipDefaults({
          id: `clip-ai-broll-${Math.round(start * 100)}-${current.clips.length + 1}`,
          trackId: trackIdForKind("broll", current.tracks),
          kind: "broll",
          title: action.title ?? "AI B-Roll Cutaway",
          startSec: start,
          durationSec: dur,
          transitionIn: { type: "Cross Dissolve", durationSec: 0.25 },
          transitionOut: { type: "Cross Dissolve", durationSec: 0.25 },
        });
        current.clips.push(brollClip);
        targets.add("V2 B-Roll");
        changes.push(`Insert B-roll cutaway "${brollClip.title}" at ${start}s (${dur}s)`);
        break;
      }

      case "add_captions": {
        const segments = analysis?.raw_analysis?.speech_recognition?.segments ?? [];
        if (segments.length > 0) {
          const created = segments.slice(0, 12).map((seg, idx) => {
            const s = parseTimeToken(seg.start) ?? idx * 2;
            const e = parseTimeToken(seg.end) ?? s + 2;
            const text = seg.preview_note || `Caption ${idx + 1}`;
            return createClipDefaults({
              id: `clip-ai-cap-${idx + 1}-${Math.round(s * 100)}`,
              trackId: trackIdForKind("captions", current.tracks),
              kind: "captions",
              title: text.slice(0, 28),
              subtitleText: text,
              startSec: round2(s),
              durationSec: round2(Math.max(0.4, e - s)),
            });
          });
          current.clips.push(...created);
          targets.add("C1 Captions");
          changes.push(`Generate ${created.length} synced caption clips from transcript on C1`);
        } else {
          const start = round2(Math.max(0, action.startSec));
          const text = action.text ?? "Crystal-clear dialogue synced to visual pacing.";
          const capClip = createClipDefaults({
            id: `clip-ai-cap-${Math.round(start * 100)}-${current.clips.length + 1}`,
            trackId: trackIdForKind("captions", current.tracks),
            kind: "captions",
            title: text.slice(0, 28),
            subtitleText: text,
            startSec: start,
            durationSec: 3.0,
          });
          current.clips.push(capClip);
          targets.add("C1 Captions");
          changes.push(`Add caption block on C1 at ${start}s`);
        }
        break;
      }

      case "remove_silences": {
        const windows = analysis?.raw_analysis?.silence_detection?.windows ?? [];
        const silences = windows
          .map((w) => {
            const parts = w.window.split(/[-–]/);
            if (parts.length !== 2) return null;
            const start = parseTimeToken(parts[0]);
            const end = parseTimeToken(parts[1]);
            if (start === null || end === null || end <= start) return null;
            return { start, end };
          })
          .filter((x): x is { start: number; end: number } => x !== null);
        if (silences.length > 0) {
          let totalRemoved = 0;
          const sorted = [...silences].sort((a, b) => b.start - a.start);
          for (const seg of sorted) {
            const len = round2(seg.end - seg.start);
            if (len < 0.35) continue;
            totalRemoved += len;
            const res = executeAtomicActions(
              current,
              [{ type: "cut_range", startSec: seg.start, endSec: seg.end }],
              selectedClipId,
              playheadSec,
              null
            );
            current = res.nextDocument;
          }
          destructive = true;
          targets.add("Silence Segments");
          changes.push(`Removed ${silences.length} detected silence gaps (${round2(totalRemoved)}s dead air)`);
        } else {
          current.clips = current.clips.map((c) =>
            c.kind === "main" || c.kind === "voice"
              ? {
                  ...c,
                  noiseReduction: true,
                  effects: Array.from(new Set([...c.effects, "Tighten Dead Air"])),
                }
              : c
          );
          targets.add("Main & Voice Clips");
          changes.push("Enabled dead-air cleanup & noise suppression on dialogue tracks (run Smart Analysis for exact silence timestamps)");
        }
        break;
      }

      case "pro_clean_edit": {
        current.clips = current.clips.map((c) => {
          if (c.kind === "main" || c.kind === "broll") {
            return {
              ...c,
              noiseReduction: true,
              voiceClarity: true,
              color: {
                ...c.color,
                contrast: Math.max(c.color.contrast, 110),
                saturation: Math.max(c.color.saturation, 108),
                warmth: c.color.warmth === 0 ? 4 : c.color.warmth,
                lutPreset: c.color.lutPreset === "Neutral Rec.709" ? "Vibrant Studio Pro" : c.color.lutPreset,
              },
              transitionIn: c.startSec > 0 && c.transitionIn.type === "None" ? { type: "Cross Dissolve", durationSec: 0.2 } : c.transitionIn,
              effects: Array.from(new Set([...c.effects, "Studio Polish"])),
            };
          }
          if (c.kind === "music") {
            return { ...c, volume: Math.min(c.volume, 35) };
          }
          return c;
        });
        targets.add("Full Timeline");
        changes.push("Applied Studio Polish: Vibrant color boost, vocal clarity, noise reduction, music ducking (35%), and 0.2s cross dissolves");
        break;
      }
    }
  }

  return {
    nextDocument: current,
    changes,
    destructive,
    targetDescription: targets.size > 0 ? Array.from(targets).join(", ") : "Timeline",
  };
}

/**
 * Rich multi-clause natural-language & Tanglish parser so every edit instruction works accurately offline too.
 */
export function parseNaturalLanguageActions(
  rawCommand: string,
  doc: TimelineDocument,
  playheadSec: number
): AtomicEditAction[] {
  const actions: AtomicEditAction[] = [];
  const cmd = rawCommand.trim();
  const lower = cmd.toLowerCase();

  // 1. Aspect Ratio
  if (/\b9\s*:\s*16\b|vertical|reels?|shorts?|tiktok/.test(lower)) {
    actions.push({ type: "set_aspect_ratio", aspectRatio: "9:16" });
  } else if (/\b16\s*:\s*9\b|widescreen|landscape|youtube(?!\s*short)/.test(lower)) {
    actions.push({ type: "set_aspect_ratio", aspectRatio: "16:9" });
  } else if (/\b1\s*:\s*1\b|square/.test(lower)) {
    actions.push({ type: "set_aspect_ratio", aspectRatio: "1:1" });
  } else if (/\b4\s*:\s*5\b|portrait|instagram\s*feed/.test(lower)) {
    actions.push({ type: "set_aspect_ratio", aspectRatio: "4:5" });
  }

  // 2. Cut time range e.g. "cut 2s to 5s" / "remove 0:02 to 0:06" / "delete 1.5 - 3s"
  const rangeRegex =
    /(?:cut|remove|delete|trim\s*out)\s*(?:from\s*)?(\d{1,2}:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:s|sec|secs)?)\s*(?:to|-|–)\s*(\d{1,2}:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:s|sec|secs)?)/gi;
  let rm: RegExpExecArray | null;
  while ((rm = rangeRegex.exec(lower)) !== null) {
    const startSec = parseTimeToken(rm[1]);
    const endSec = parseTimeToken(rm[2]);
    if (startSec !== null && endSec !== null && endSec > startSec) {
      actions.push({ type: "cut_range", startSec, endSec });
    }
  }

  // 3. Split at timestamp or playhead
  if (/split|razor|divide/.test(lower)) {
    const atMatch = /(?:at|@|in|la)\s*(\d{1,2}:\d{1,2}(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:s|sec|secs)?)/.exec(lower);
    const atSec = atMatch ? parseTimeToken(atMatch[1]) ?? playheadSec : playheadSec;
    actions.push({ type: "split_clip", atSec });
  }

  // 4. Trim first/last N seconds
  const trimFirst = /trim\s*(?:first|start(?:\s*by)?)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs)?/.exec(lower);
  if (trimFirst) {
    actions.push({ type: "trim_clip", trimStartDelta: Number(trimFirst[1]) });
  }
  const trimLast = /trim\s*(?:last|end(?:\s*by)?)\s*(\d+(?:\.\d+)?)\s*(?:s|sec|secs)?/.exec(lower);
  if (trimLast) {
    actions.push({ type: "trim_clip", trimEndDelta: Number(trimLast[1]) });
  }

  // 5. Delete selected/named clip (only if not already a range cut)
  if (actions.every((a) => a.type !== "cut_range") && /remove\s+this|delete\s+(?:this|clip|selected|b-?roll|music|text)|cut\s+this/.test(lower)) {
    const kind: TrackKind | undefined = /b-?roll/.test(lower)
      ? "broll"
      : /music/.test(lower)
        ? "music"
        : /text|title/.test(lower)
          ? "text"
          : undefined;
    actions.push({ type: "delete_clip", trackKind: kind });
  }

  // 6. Silence / Dead Air removal
  if (/silence|dead\s*air|pause|umms?|filler/.test(lower)) {
    actions.push({ type: "remove_silences" });
  }

  // 7. Speed / Slow-mo / Fast
  const speedMatch = /(\d+(?:\.\d+)?)\s*x\b|speed\s*(?:to|at|=)?\s*(\d+(?:\.\d+)?)/.exec(lower);
  if (speedMatch) {
    const val = Number(speedMatch[1] ?? speedMatch[2]);
    if (val >= 0.25 && val <= 4) {
      actions.push({ type: "set_speed", speed: val });
    }
  } else if (/slow\s*mo|slow\s*motion|slow\s*down/.test(lower)) {
    actions.push({ type: "set_speed", speed: 0.5 });
  } else if (/speed\s*up|fast\s*forward|faster|fast\s*ah/.test(lower)) {
    actions.push({ type: "set_speed", speed: 1.5 });
  }

  // 8. Zoom / Scale / Rotation
  const zoomMatch = /(?:zoom|scale)\s*(?:in|to|at)?\s*(\d{2,3})\s*%?/.exec(lower);
  if (zoomMatch) {
    actions.push({ type: "set_transform", scale: Number(zoomMatch[1]) });
  } else if (/zoom\s*in|punch\s*in|close\s*up/.test(lower)) {
    actions.push({ type: "set_transform", scale: 120 });
  } else if (/zoom\s*out|reset\s*(?:zoom|scale|fram)/.test(lower)) {
    actions.push({ type: "set_transform", scale: 100, positionX: 0, positionY: 0 });
  }
  const rotMatch = /rotate\s*(-?\d{1,3})/.exec(lower);
  if (rotMatch) {
    actions.push({ type: "set_transform", rotation: Number(rotMatch[1]) });
  }

  // 9. Color Grading & Moods
  if (/black\s*(?:&|and)\s*white|b&w|monochrome|noir/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      saturation: 0,
      contrast: 122,
      lutPreset: "Monochrome Noir",
      effectTag: "B&W Noir",
    });
  } else if (/cinematic|teal\s*(?:&|and)\s*amber|film\s*look|movie\s*look/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      contrast: 118,
      saturation: 95,
      warmth: 10,
      lutPreset: "Cinematic Teal & Amber",
      effectTag: "Cinematic LUT",
    });
  } else if (/vibrant|colour?ful|pop|punchy\s*color/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      contrast: 112,
      saturation: 128,
      warmth: 4,
      lutPreset: "Vibrant Pop",
      effectTag: "Vibrant Color",
    });
  } else if (/warm|golden|sunset/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      warmth: 22,
      saturation: 110,
      lutPreset: "Golden Warmth",
      effectTag: "Warm Grade",
    });
  } else if (/cool|cold|blue\s*tone/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      warmth: -20,
      contrast: 108,
      lutPreset: "Cool Arctic",
      effectTag: "Cool Grade",
    });
  } else if (/brighten|brighter|exposure/.test(lower)) {
    actions.push({
      type: "set_color",
      applyToAllVideo: true,
      brightness: 118,
      contrast: 106,
      lutPreset: "Bright Clean",
    });
  }

  // 10. Audio / Voice / Denoise / Music / Fades
  if (/mute\s*music|music\s*mute|remove\s*music\s*volume/.test(lower)) {
    actions.push({ type: "set_audio", trackKind: "music", volume: 0 });
  } else if (/duck\s*music|lower\s*music/.test(lower)) {
    actions.push({ type: "set_audio", trackKind: "music", volume: 30 });
  }
  if (/noise|denoise|hum|background\s*sound/.test(lower)) {
    actions.push({ type: "set_audio", trackKind: "main", noiseReduction: true, effectTag: "Audio Room Denoise" });
    actions.push({ type: "set_audio", trackKind: "voice", noiseReduction: true, effectTag: "Audio Room Denoise" });
  }
  if (/voice|clear|dialogue|vocal|crispy/.test(lower)) {
    actions.push({
      type: "set_audio",
      trackKind: "main",
      voiceClarity: true,
      noiseReduction: true,
      volume: 118,
      effectTag: "Dialogue EQ + Compression",
    });
    actions.push({ type: "set_audio", trackKind: "music", volume: 40 });
  }
  if (/fade\s*in/.test(lower)) {
    actions.push({ type: "set_audio", fadeInSec: 0.6 });
  }
  if (/fade\s*out/.test(lower)) {
    actions.push({ type: "set_audio", fadeOutSec: 0.8 });
  }

  // 11. Transitions
  if (/whip\s*pan/.test(lower)) {
    actions.push({ type: "set_transition", transitionIn: "Whip Pan", durationSec: 0.25 });
  } else if (/j-?cut/.test(lower)) {
    actions.push({ type: "set_transition", transitionIn: "J-Cut", durationSec: 0.3 });
  } else if (/dip\s*to\s*black|fade\s*to\s*black/.test(lower)) {
    actions.push({ type: "set_transition", transitionOut: "Dip to Black", durationSec: 0.4 });
  } else if (/cross\s*dissolve|dissolve|smooth\s*transition/.test(lower)) {
    actions.push({ type: "set_transition", transitionIn: "Cross Dissolve", durationSec: 0.35 });
  }

  // 12. Add Text / Title (supports quoted text)
  if (/add\s*(?:text|title|heading|hook)|title\s*['"]/.test(lower)) {
    const quoted = /['"]([^'"]{1,60})['"]/.exec(cmd);
    const atMatch = /(?:at|@)\s*(\d+(?:\.\d+)?)\s*(?:s|sec)?/.exec(lower);
    const startSec = atMatch ? Number(atMatch[1]) : playheadSec;
    actions.push({
      type: "add_text",
      text: quoted?.[1] ?? "GEN CUT AI Title",
      startSec,
    });
  }

  // 13. Add B-roll
  if (/b-?roll|cutaway/.test(lower) && !/delete\s*b-?roll|remove\s*b-?roll/.test(lower)) {
    const atMatch = /(?:at|@)\s*(\d+(?:\.\d+)?)\s*(?:s|sec)?/.exec(lower);
    actions.push({
      type: "add_broll",
      startSec: atMatch ? Number(atMatch[1]) : playheadSec,
    });
  }

  // 14. Add Captions / Subtitles
  if (/subtitle|caption/.test(lower)) {
    actions.push({ type: "add_captions", startSec: playheadSec });
  }

  // 15. Move clip
  const moveMatch = /move\s*(?:clip\s*)?(?:to|at)\s*(\d+(?:\.\d+)?)\s*(?:s|sec)?/.exec(lower);
  if (moveMatch) {
    actions.push({ type: "move_clip", startSec: Number(moveMatch[1]) });
  }

  // 16. Reference match or general Pro / Clean / Super / Neat edit
  if (/reference|match\s*style|pro\s*edit|clean\s*edit|polish|punchy|neat\s*edit|super\s*edit|auto\s*edit/.test(lower)) {
    actions.push({ type: "pro_clean_edit" });
  }

  return actions;
}

const LOCAL_OLLAMA_URL = "http://127.0.0.1:11434";
const GEMINI_STORAGE_KEY = "gencut_gemini_api_key";
const GROQ_STORAGE_KEY = "gencut_groq_api_key";

export interface FreeAiKeys {
  geminiKey: string;
  groqKey: string;
}

export function getStoredAiKeys(): FreeAiKeys {
  const envGemini = process.env.NEXT_PUBLIC_GEMINI_API_KEY?.trim() ?? "";
  const envGroq = process.env.NEXT_PUBLIC_GROQ_API_KEY?.trim() ?? "";
  if (typeof window === "undefined") {
    return { geminiKey: envGemini, groqKey: envGroq };
  }
  try {
    return {
      geminiKey: window.localStorage.getItem(GEMINI_STORAGE_KEY)?.trim() || envGemini,
      groqKey: window.localStorage.getItem(GROQ_STORAGE_KEY)?.trim() || envGroq,
    };
  } catch {
    return { geminiKey: envGemini, groqKey: envGroq };
  }
}

export function saveStoredAiKeys(keys: Partial<FreeAiKeys>): void {
  if (typeof window === "undefined") return;
  try {
    if (keys.geminiKey !== undefined) {
      const v = keys.geminiKey.trim();
      if (v) window.localStorage.setItem(GEMINI_STORAGE_KEY, v);
      else window.localStorage.removeItem(GEMINI_STORAGE_KEY);
    }
    if (keys.groqKey !== undefined) {
      const v = keys.groqKey.trim();
      if (v) window.localStorage.setItem(GROQ_STORAGE_KEY, v);
      else window.localStorage.removeItem(GROQ_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function probeLocalOllama(): Promise<LocalOllamaStatus> {
  try {
    const resp = await fetch(`${LOCAL_OLLAMA_URL}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(1800),
    });
    if (!resp.ok) return { connected: false, model: null, models: [] };
    const data = (await resp.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? []).map((m) => String(m.name ?? "")).filter(Boolean);
    const preferred =
      models.find((m) => /qwen.*(7b|14b|3b|4b|8b)/i.test(m) && !/-vl/i.test(m)) ??
      models.find((m) => /qwen|llama|mistral|gemma/i.test(m) && !/-vl/i.test(m)) ??
      models[0] ??
      null;
    return { connected: true, model: preferred, models };
  } catch {
    return { connected: false, model: null, models: [] };
  }
}

function buildAgentPrompts(
  cmd: string,
  doc: TimelineDocument,
  selectedClipId: string | null,
  playheadSec: number,
  analysis: ProjectAnalysisReport | null
): { systemPrompt: string; userPayload: string } {
  const compactTimeline = {
    aspectRatio: doc.settings.aspectRatio,
    playheadSec: round2(playheadSec),
    selectedClipId,
    clips: doc.clips.slice(0, 24).map((c) => ({
      id: c.id,
      kind: c.kind,
      title: c.title,
      startSec: c.startSec,
      durationSec: c.durationSec,
      speed: c.speed,
      scale: c.scale,
      volume: c.volume,
      lutPreset: c.color.lutPreset,
    })),
    detectedSilences: (analysis?.raw_analysis?.silence_detection?.windows ?? []).slice(0, 12),
    transcriptCount: analysis?.raw_analysis?.speech_recognition?.segments?.length ?? 0,
  };

  const systemPrompt = `You are GEN CUT AI's expert Video Editing Agent. Understand ANY user request in English, Tamil, or Tanglish ("cut pannu", "fast ah podu", "warm look vachu 9:16 maathu", etc.) and convert it into exact JSON timeline actions.
Return ONLY valid JSON: {"summary": "concise human-friendly explanation", "actions": [...]}

Allowed action objects:
- {"type":"split_clip","targetClipId":"optional","atSec":number}
- {"type":"cut_range","startSec":number,"endSec":number}
- {"type":"delete_clip","targetClipId":"optional","trackKind":"optional"}
- {"type":"trim_clip","targetClipId":"optional","trimStartDelta":number,"trimEndDelta":number}
- {"type":"move_clip","targetClipId":"optional","startSec":number}
- {"type":"set_speed","targetClipId":"optional","speed":0.25_to_4.0}
- {"type":"set_transform","targetClipId":"optional","scale":25_to_300,"positionX":number,"positionY":number,"rotation":number}
- {"type":"set_color","applyToAllVideo":boolean,"brightness":50_to_150,"contrast":50_to_150,"saturation":0_to_200,"warmth":-50_to_50,"lutPreset":"string"}
- {"type":"set_audio","trackKind":"main|voice|music|sfx","volume":0_to_200,"noiseReduction":boolean,"voiceClarity":boolean,"fadeInSec":number,"fadeOutSec":number}
- {"type":"set_transition","targetClipId":"optional","transitionIn":"Cross Dissolve|Whip Pan|J-Cut|Dip to Black","durationSec":number}
- {"type":"set_aspect_ratio","aspectRatio":"16:9|9:16|1:1|4:5"}
- {"type":"add_text","text":"string","startSec":number,"durationSec":number}
- {"type":"add_broll","title":"string","startSec":number,"durationSec":number}
- {"type":"add_captions","startSec":number,"text":"optional"}
- {"type":"remove_silences"}
- {"type":"pro_clean_edit"}`;

  return {
    systemPrompt,
    userPayload: JSON.stringify({ command: cmd, timeline: compactTimeline }),
  };
}

function tryBuildProposalFromAiJson(
  rawJson: string,
  cmd: string,
  idSeed: string,
  doc: TimelineDocument,
  selectedClipId: string | null,
  playheadSec: number,
  analysis: ProjectAnalysisReport | null,
  modelName: string
): (AssistantProposal & { usedOllama: boolean; modelName: string | null }) | null {
  try {
    const cleaned = rawJson.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as {
      summary?: string;
      actions?: AtomicEditAction[];
    };
    if (!Array.isArray(parsed.actions) || parsed.actions.length === 0) return null;
    const exec = executeAtomicActions(doc, parsed.actions, selectedClipId, playheadSec, analysis);
    if (exec.changes.length === 0) return null;
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary: parsed.summary || exec.changes[0],
      destructive: exec.destructive,
      changes: exec.changes,
      targetDescription: exec.targetDescription,
      nextDocument: exec.nextDocument,
      usedOllama: true,
      modelName,
    };
  } catch {
    return null;
  }
}

async function callGeminiFreePlanner(
  apiKey: string,
  systemPrompt: string,
  userPayload: string
): Promise<string | null> {
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: userPayload }] }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json",
        },
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ?? null;
  } catch {
    return null;
  }
}

async function callGroqFreePlanner(
  apiKey: string,
  systemPrompt: string,
  userPayload: string
): Promise<string | null> {
  try {
    const resp = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: AbortSignal.timeout(18000),
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        temperature: 0.1,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPayload },
        ],
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content?.trim() ?? null;
  } catch {
    return null;
  }
}

/**
 * Calls Free Cloud AI (Google Gemini / Groq) or Local Ollama to translate ANY natural-language
 * or Tanglish instruction into exact AtomicEditActions, falling back cleanly to the multi-clause parser.
 */
export async function runSmartTimelineAgent(
  rawCommand: string,
  doc: TimelineDocument,
  selectedClipId: string | null,
  playheadSec: number,
  analysis: ProjectAnalysisReport | null
): Promise<AssistantProposal & { usedOllama: boolean; modelName: string | null }> {
  const cmd = rawCommand.trim();
  const idSeed = `${cmd.length}_${Math.round(playheadSec * 10)}_${Date.now() % 10000}`;
  const { systemPrompt, userPayload } = buildAgentPrompts(cmd, doc, selectedClipId, playheadSec, analysis);
  const { geminiKey, groqKey } = getStoredAiKeys();

  // 1. Try Google Gemini Free Tier if configured
  if (geminiKey) {
    const raw = await callGeminiFreePlanner(geminiKey, systemPrompt, userPayload);
    if (raw) {
      const built = tryBuildProposalFromAiJson(
        raw,
        cmd,
        idSeed,
        doc,
        selectedClipId,
        playheadSec,
        analysis,
        "gemini-2.5-flash"
      );
      if (built) return built;
    }
  }

  // 2. Try Groq Free Tier if configured
  if (groqKey) {
    const raw = await callGroqFreePlanner(groqKey, systemPrompt, userPayload);
    if (raw) {
      const built = tryBuildProposalFromAiJson(
        raw,
        cmd,
        idSeed,
        doc,
        selectedClipId,
        playheadSec,
        analysis,
        "groq:llama-3.3-70b"
      );
      if (built) return built;
    }
  }

  // 3. Try Local Ollama if running on the user's PC
  const ollama = await probeLocalOllama();
  if (ollama.connected && ollama.model) {
    try {
      const resp = await fetch(`${LOCAL_OLLAMA_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(25000),
        body: JSON.stringify({
          model: ollama.model,
          stream: false,
          format: "json",
          options: { temperature: 0.1, num_ctx: 4096 },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPayload },
          ],
        }),
      });

      if (resp.ok) {
        const body = (await resp.json()) as { message?: { content?: string } };
        const rawJson = String(body.message?.content ?? "").trim();
        const built = tryBuildProposalFromAiJson(
          rawJson,
          cmd,
          idSeed,
          doc,
          selectedClipId,
          playheadSec,
          analysis,
          ollama.model
        );
        if (built) return built;
      }
    } catch {
      // Fall through seamlessly to deterministic multi-clause parser
    }
  }

  const parsedActions = parseNaturalLanguageActions(cmd, doc, playheadSec);
  if (parsedActions.length === 0) {
    return {
      id: `prop-${idSeed}`,
      command: cmd,
      summary:
        "Didn't match a specific timeline edit yet. Try things like: \"split at 2.5s, 1.5x speed, 9:16 vertical, warm color, add title 'Hook'\"",
      destructive: false,
      changes: [
        "No changes queued — specify an edit (e.g. cut 1s to 3s, split at 4s, speed 1.5x, zoom 120%, mute music, 9:16 reels, remove silences, cinematic grade).",
      ],
      targetDescription: "None",
      nextDocument: doc,
      usedOllama: false,
      modelName: ollama.model,
    };
  }

  const exec = executeAtomicActions(doc, parsedActions, selectedClipId, playheadSec, analysis);
  return {
    id: `prop-${idSeed}`,
    command: cmd,
    summary:
      exec.changes.length === 1
        ? exec.changes[0]
        : `Planned ${exec.changes.length} coordinated timeline edits for "${cmd.slice(0, 40)}"`,
    destructive: exec.destructive,
    changes: exec.changes,
    targetDescription: exec.targetDescription,
    nextDocument: exec.nextDocument,
    usedOllama: false,
    modelName: ollama.model,
  };
}
