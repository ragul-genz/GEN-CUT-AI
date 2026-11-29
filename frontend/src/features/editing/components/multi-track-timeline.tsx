"use client";

import * as React from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Lock,
  Scissors,
  Trash2,
  Unlock,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { SceneItem } from "@/services/ai-engine.service";
import { cn } from "@/lib/utils";
import { formatTimecode, getSequenceDuration } from "../timeline-utils";
import type { TimelineClip, TimelineTrack } from "../types";

interface MultiTrackTimelineProps {
  fps: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  selectedClipId: string | null;
  playheadSec: number;
  zoomPxPerSec: number;
  onSelectClip: (clipId: string | null) => void;
  onSeek: (sec: number) => void;
  onZoomChange: (pxPerSec: number) => void;
  onToggleTrackVisibility: (trackId: string) => void;
  onToggleTrackLock: (trackId: string) => void;
  onToggleTrackMute: (trackId: string) => void;
  onCommitClipTransform: (
    clipId: string,
    patch: { startSec: number; durationSec: number; trimInSec: number },
    commitHistory: boolean
  ) => void;
  onSplitAtPlayhead: () => void;
  onDeleteSelected: () => void;
  onReorderClip?: (direction: "earlier" | "later") => void;
  waveformPeaks?: number[];
  scenes?: SceneItem[];
}

type DragMode = "move" | "trim-start" | "trim-end";

export function MultiTrackTimeline({
  fps,
  tracks,
  clips,
  selectedClipId,
  playheadSec,
  zoomPxPerSec,
  onSelectClip,
  onSeek,
  onZoomChange,
  onToggleTrackVisibility,
  onToggleTrackLock,
  onToggleTrackMute,
  onCommitClipTransform,
  onSplitAtPlayhead,
  onDeleteSelected,
  onReorderClip,
  waveformPeaks = [],
  scenes = [],
}: MultiTrackTimelineProps) {
  const totalSec = React.useMemo(() => getSequenceDuration(clips), [clips]);
  const timelineWidthPx = Math.max(760, Math.round(totalSec * zoomPxPerSec));
  const lanesRef = React.useRef<HTMLDivElement | null>(null);

  const [dragState, setDragState] = React.useState<{
    clipId: string;
    mode: DragMode;
    startX: number;
    origStart: number;
    origDur: number;
    origTrimIn: number;
    snapshot: { startSec: number; durationSec: number; trimInSec: number };
  } | null>(null);

  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedTrackLocked = Boolean(
    selectedClip && tracks.find((t) => t.id === selectedClip.trackId)?.locked
  );
  const siblingClips = React.useMemo(() => {
    if (!selectedClip) return [];
    return clips
      .filter((c) => c.trackId === selectedClip.trackId)
      .sort((a, b) => a.startSec - b.startSec || a.id.localeCompare(b.id));
  }, [clips, selectedClip]);
  const siblingIdx = selectedClip ? siblingClips.findIndex((c) => c.id === selectedClip.id) : -1;
  const canReorderEarlier = Boolean(onReorderClip && !selectedTrackLocked && siblingIdx > 0);
  const canReorderLater = Boolean(
    onReorderClip && !selectedTrackLocked && siblingIdx !== -1 && siblingIdx < siblingClips.length - 1
  );

  const canSplit = Boolean(
    selectedClip &&
      !selectedTrackLocked &&
      playheadSec > selectedClip.startSec + 0.2 &&
      playheadSec < selectedClip.startSec + selectedClip.durationSec - 0.2
  );

  // Smooth pointer drag handling for moving & edge-trimming clips
  React.useEffect(() => {
    if (!dragState) return;

    function handleMove(ev: PointerEvent) {
      if (!dragState) return;
      const dx = ev.clientX - dragState.startX;
      const dt = dx / zoomPxPerSec;

      if (dragState.mode === "move") {
        const nextStart = Math.max(0, Number((dragState.origStart + dt).toFixed(2)));
        onCommitClipTransform(
          dragState.clipId,
          {
            startSec: nextStart,
            durationSec: dragState.origDur,
            trimInSec: dragState.origTrimIn,
          },
          false
        );
      } else if (dragState.mode === "trim-start") {
        const clampedDt = Math.min(
          dragState.origDur - 0.25,
          Math.max(-dragState.origStart, dt)
        );
        const nextStart = Number((dragState.origStart + clampedDt).toFixed(2));
        const nextDur = Number((dragState.origDur - clampedDt).toFixed(2));
        const nextTrimIn = Math.max(0, Number((dragState.origTrimIn + clampedDt).toFixed(2)));
        onCommitClipTransform(
          dragState.clipId,
          { startSec: nextStart, durationSec: nextDur, trimInSec: nextTrimIn },
          false
        );
      } else {
        const nextDur = Math.max(0.25, Number((dragState.origDur + dt).toFixed(2)));
        onCommitClipTransform(
          dragState.clipId,
          {
            startSec: dragState.origStart,
            durationSec: nextDur,
            trimInSec: dragState.origTrimIn,
          },
          false
        );
      }
    }

    function handleUp() {
      if (!dragState) return;
      const current = clips.find((c) => c.id === dragState.clipId);
      if (current) {
        onCommitClipTransform(
          dragState.clipId,
          {
            startSec: current.startSec,
            durationSec: current.durationSec,
            trimInSec: current.trimInSec,
          },
          true
        );
      }
      setDragState(null);
    }

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [dragState, zoomPxPerSec, clips, onCommitClipTransform]);

  function startClipDrag(
    ev: React.PointerEvent,
    clip: TimelineClip,
    mode: DragMode
  ) {
    ev.stopPropagation();
    const track = tracks.find((t) => t.id === clip.trackId);
    onSelectClip(clip.id);
    if (track?.locked) return;

    setDragState({
      clipId: clip.id,
      mode,
      startX: ev.clientX,
      origStart: clip.startSec,
      origDur: clip.durationSec,
      origTrimIn: clip.trimInSec,
      snapshot: {
        startSec: clip.startSec,
        durationSec: clip.durationSec,
        trimInSec: clip.trimInSec,
      },
    });
  }

  function handleRulerClick(ev: React.MouseEvent<HTMLDivElement>) {
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = Math.max(0, ev.clientX - rect.left);
    onSeek(Number((x / zoomPxPerSec).toFixed(2)));
  }

  const rulerTicks: number[] = [];
  const stepSec = zoomPxPerSec < 45 ? 2 : 1;
  for (let s = 0; s <= totalSec; s += stepSec) {
    rulerTicks.push(s);
  }

  return (
    <section
      className="flex h-[290px] shrink-0 flex-col border-t select-none lg:h-[310px]"
      style={{
        backgroundColor: "var(--studio-panel-alt)",
        borderColor: "var(--studio-border)",
      }}
    >
      {/* Timeline Action Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5"
        style={{
          backgroundColor: "var(--studio-panel)",
          borderColor: "var(--studio-border)",
        }}
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canSplit}
            onClick={onSplitAtPlayhead}
            title="Split selected clip at playhead (S)"
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Scissors className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            Split Clip
          </button>
          {onReorderClip ? (
            <div className="inline-flex items-center rounded border border-slate-700 bg-white/5">
              <button
                type="button"
                aria-label="Reorder clip earlier"
                disabled={!canReorderEarlier}
                onClick={() => onReorderClip("earlier")}
                title="Swap selected clip earlier on track"
                className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ChevronLeft className="h-3 w-3" />
                Earlier
              </button>
              <span className="h-4 w-px bg-slate-700" aria-hidden="true" />
              <button
                type="button"
                aria-label="Reorder clip later"
                disabled={!canReorderLater}
                onClick={() => onReorderClip("later")}
                title="Swap selected clip later on track"
                className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-medium text-slate-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Later
                <ChevronRight className="h-3 w-3" />
              </button>
            </div>
          ) : null}
          <button
            type="button"
            disabled={!selectedClip}
            onClick={onDeleteSelected}
            title="Delete selected clip (Del)"
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-red-500/20 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete Clip
          </button>
          <span className="hidden font-mono text-[11px] text-slate-400 sm:inline">
            Playhead: {formatTimecode(playheadSec, fps)}
          </span>
          {scenes.length > 0 ? (
            <span className="hidden items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-300 md:inline-flex">
              <ArrowLeftRight className="h-2.5 w-2.5" />
              {scenes.length} Scene{scenes.length === 1 ? "" : "s"}
            </span>
          ) : null}
        </div>

        {/* Zoom Controls */}
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <button
            type="button"
            aria-label="Zoom out timeline"
            onClick={() => onZoomChange(Math.max(24, zoomPxPerSec - 14))}
            className="rounded p-1 hover:bg-white/5 hover:text-white"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            aria-label="Timeline zoom"
            min={24}
            max={160}
            value={zoomPxPerSec}
            onChange={(e) => onZoomChange(Number(e.target.value))}
            className="h-1 w-24 cursor-pointer accent-[var(--brand-primary)]"
          />
          <button
            type="button"
            aria-label="Zoom in timeline"
            onClick={() => onZoomChange(Math.min(160, zoomPxPerSec + 14))}
            className="rounded p-1 hover:bg-white/5 hover:text-white"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Track Headers + Scrollable Multi-Track Canvas */}
      <div className="flex flex-1 overflow-auto">
        {/* Track Control Headers (Fixed Left) */}
        <div
          className="sticky left-0 z-20 w-[195px] shrink-0 border-r"
          style={{
            backgroundColor: "var(--studio-panel)",
            borderColor: "var(--studio-border)",
          }}
        >
          {/* Ruler corner */}
          <div
            className="flex h-7 items-center border-b px-3 font-mono text-[10px] uppercase tracking-wider text-slate-500"
            style={{ borderColor: "var(--studio-border)" }}
          >
            Tracks (8)
          </div>

          {tracks.map((track) => (
            <div
              key={track.id}
              className="flex h-8 items-center justify-between border-b px-2 text-[11px]"
              style={{ borderColor: "var(--studio-border)" }}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="inline-flex h-4 w-6 shrink-0 items-center justify-center rounded font-mono text-[9px] font-bold text-white"
                  style={{ backgroundColor: track.accentColor }}
                >
                  {track.code}
                </span>
                <span
                  className={cn(
                    "truncate text-[11px]",
                    track.visible ? "text-slate-200" : "text-slate-500 line-through"
                  )}
                >
                  {track.label}
                </span>
              </div>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  aria-label={`Toggle ${track.label} visibility`}
                  onClick={() => onToggleTrackVisibility(track.id)}
                  className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                >
                  {track.visible ? (
                    <Eye className="h-3 w-3" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-slate-600" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Toggle ${track.label} lock`}
                  onClick={() => onToggleTrackLock(track.id)}
                  className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                >
                  {track.locked ? (
                    <Lock className="h-3 w-3 text-amber-400" />
                  ) : (
                    <Unlock className="h-3 w-3" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Toggle ${track.label} mute`}
                  onClick={() => onToggleTrackMute(track.id)}
                  className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
                >
                  {track.muted ? (
                    <VolumeX className="h-3 w-3 text-red-400" />
                  ) : (
                    <Volume2 className="h-3 w-3" />
                  )}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Time Ruler + 8 Track Lanes */}
        <div
          ref={lanesRef}
          className="relative flex-1"
          style={{ minWidth: `${timelineWidthPx}px` }}
        >
          {/* Time Ruler */}
          <div
            role="slider"
            aria-label="Timeline playhead scrubber"
            aria-valuemin={0}
            aria-valuemax={totalSec}
            aria-valuenow={playheadSec}
            tabIndex={0}
            onClick={handleRulerClick}
            className="relative h-7 cursor-pointer border-b bg-[#0E1018]"
            style={{ borderColor: "var(--studio-border)" }}
          >
            {rulerTicks.map((sec) => (
              <div
                key={sec}
                className="absolute top-0 flex h-full flex-col justify-between border-l border-slate-800 pl-1"
                style={{ left: `${sec * zoomPxPerSec}px` }}
              >
                <span className="font-mono text-[9px] text-slate-500">{sec}s</span>
              </div>
            ))}
            {scenes.map((sc) => (
              <button
                key={`marker-${sc.id ?? sc.index}`}
                type="button"
                aria-label={`Scene marker ${sc.index}`}
                title={`Scene ${sc.index}: ${sc.start_sec}s – ${sc.end_sec}s`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  onSeek(sc.start_sec);
                }}
                className="absolute bottom-0.5 z-20 -translate-x-1/2 rounded bg-amber-400/90 px-1 font-mono text-[8px] font-bold text-black hover:bg-amber-300"
                style={{ left: `${sc.start_sec * zoomPxPerSec}px` }}
              >
                S{sc.index}
              </button>
            ))}
          </div>

          {/* Track Rows */}
          {tracks.map((track) => {
            const trackClips = clips.filter((c) => c.trackId === track.id);
            return (
              <div
                key={track.id}
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    const rect = e.currentTarget.getBoundingClientRect();
                    onSeek(Math.max(0, Number(((e.clientX - rect.left) / zoomPxPerSec).toFixed(2))));
                    onSelectClip(null);
                  }
                }}
                className={cn(
                  "relative h-8 border-b transition-opacity",
                  track.locked && "bg-amber-950/10",
                  !track.visible && "opacity-45"
                )}
                style={{ borderColor: "var(--studio-border)" }}
              >
                {trackClips.map((clip) => {
                  const leftPx = clip.startSec * zoomPxPerSec;
                  const widthPx = Math.max(26, clip.durationSec * zoomPxPerSec);
                  const isSelected = clip.id === selectedClipId;
                  return (
                    <div
                      key={clip.id}
                      data-clip-id={clip.id}
                      onPointerDown={(ev) => startClipDrag(ev, clip, "move")}
                      className={cn(
                        "group absolute top-1 flex h-6 cursor-grab items-center overflow-hidden rounded border px-2 text-[10px] font-medium text-white active:cursor-grabbing",
                        isSelected
                          ? "z-10 border-white ring-1 ring-white/70"
                          : "border-white/20 hover:border-white/50"
                      )}
                      style={{
                        left: `${leftPx}px`,
                        width: `${widthPx}px`,
                        backgroundColor: `${track.accentColor}38`,
                        borderLeftColor: track.accentColor,
                        borderLeftWidth: "3px",
                      }}
                    >
                      {/* Left Trim Handle */}
                      <div
                        data-trim="start"
                        onPointerDown={(ev) => startClipDrag(ev, clip, "trim-start")}
                        className="absolute left-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/50"
                      />

                      <span className="relative z-10 truncate font-mono">
                        {clip.title} ({clip.durationSec.toFixed(1)}s)
                      </span>

                      {(clip.kind === "voice" || clip.kind === "music" || clip.kind === "main") &&
                      waveformPeaks.length > 0 ? (
                        <div className="pointer-events-none absolute inset-x-1 bottom-0.5 flex h-3 items-end gap-[1px] opacity-35">
                          {waveformPeaks.slice(0, 40).map((peak, pIdx) => (
                            <div
                              key={pIdx}
                              className="flex-1 bg-white"
                              style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                            />
                          ))}
                        </div>
                      ) : null}

                      {/* Right Trim Handle */}
                      <div
                        data-trim="end"
                        onPointerDown={(ev) => startClipDrag(ev, clip, "trim-end")}
                        className="absolute right-0 top-0 h-full w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/50"
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}

          {/* Vertical Playhead Line */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 z-30 w-0.5 bg-[#4B4DFF]"
            style={{ left: `${playheadSec * zoomPxPerSec}px` }}
          >
            <div className=" -ml-1.5 h-3 w-3 rounded-b bg-[#4B4DFF]" />
          </div>
        </div>
      </div>
    </section>
  );
}
