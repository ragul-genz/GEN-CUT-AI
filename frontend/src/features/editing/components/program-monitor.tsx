"use client";

import * as React from "react";
import {
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
} from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { useAuth } from "@/hooks/use-auth";
import type { Step9cCaptionStyle } from "@/services/speech-captions.service";
import { getMediaStreamUrl } from "@/services/timeline.service";
import type { AspectRatio } from "@/types";
import { cn } from "@/lib/utils";
import { formatTimecode } from "../timeline-utils";
import type { PreviewResolution, SequenceSettings, TimelineClip, TimelineTrack } from "../types";

interface ProgramMonitorProps {
  settings: SequenceSettings;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  playheadSec: number;
  totalDurationSec: number;
  isPlaying: boolean;
  playbackSpeed: number;
  onTogglePlay: () => void;
  onSeek: (sec: number) => void;
  onChangeSpeed: (speed: number) => void;
  onChangePreviewResolution: (res: PreviewResolution) => void;
  onChangeAspectRatio?: (ratio: AspectRatio) => void;
  onChangeResolution?: (res: "720p" | "1080p" | "4K") => void;
  supports4k?: boolean;
  captionStyle?: Partial<Step9cCaptionStyle>;
}

export function ProgramMonitor({
  settings,
  tracks,
  clips,
  playheadSec,
  totalDurationSec,
  isPlaying,
  playbackSpeed,
  onTogglePlay,
  onSeek,
  onChangeSpeed,
  onChangePreviewResolution,
  onChangeAspectRatio,
  onChangeResolution,
  supports4k = false,
  captionStyle,
}: ProgramMonitorProps) {
  const { accessToken } = useAuth();
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const visibleTrackIds = React.useMemo(
    () => new Set(tracks.filter((t) => t.visible).map((t) => t.id)),
    [tracks]
  );

  const mutedTrackIds = React.useMemo(
    () => new Set(tracks.filter((t) => t.muted).map((t) => t.id)),
    [tracks]
  );

  const activeAtPlayhead = React.useMemo(
    () =>
      clips.filter(
        (c) =>
          visibleTrackIds.has(c.trackId) &&
          playheadSec >= c.startSec &&
          playheadSec <= c.startSec + c.durationSec
      ),
    [clips, visibleTrackIds, playheadSec]
  );

  const mainClip =
    activeAtPlayhead.find((c) => c.kind === "main") ??
    clips.find((c) => c.kind === "main" && visibleTrackIds.has(c.trackId)) ??
    null;

  const brollClip = activeAtPlayhead.find((c) => c.kind === "broll");
  const overlayClip = activeAtPlayhead.find((c) => c.kind === "overlay");
  const textClip = activeAtPlayhead.find((c) => c.kind === "text");
  const captionClip = activeAtPlayhead.find((c) => c.kind === "captions");

  const visualClip = brollClip ?? mainClip;
  const isAudioMuted = Boolean(
    (visualClip && mutedTrackIds.has(visualClip.trackId)) ||
      tracks.some((t) => t.kind === "voice" && t.muted)
  );
  const videoSrc = visualClip?.objectKey
    ? getMediaStreamUrl(visualClip.objectKey, accessToken)
    : null;

  // 1. Sync play/pause, playbackRate, and audio volume only when playback controls or clip change
  React.useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !visualClip) return;
    vid.playbackRate = Math.max(0.25, Math.min(4, playbackSpeed * visualClip.speed));
    vid.muted = isAudioMuted;
    vid.volume = isAudioMuted ? 0 : Math.min(1, Math.max(0, visualClip.volume / 100));

    if (isPlaying) {
      if (vid.paused) {
        void vid.play().catch(() => {});
      }
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [isPlaying, playbackSpeed, visualClip, isAudioMuted, videoSrc]);

  // 2. Correct playhead drift without spamming vid.play() or seeking before metadata loads
  React.useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !visualClip || vid.readyState < 2 || vid.seeking) return;

    const targetOffset = Math.max(
      0,
      playheadSec - visualClip.startSec + visualClip.trimInSec
    );
    const driftThreshold = isPlaying ? 0.45 : 0.08;
    if (Math.abs(vid.currentTime - targetOffset) > driftThreshold) {
      vid.currentTime = targetOffset;
    }
  }, [playheadSec, isPlaying, visualClip]);

  // 3. Release media buffers on unmount or source teardown to avoid memory leaks
  React.useEffect(() => {
    const vid = videoRef.current;
    return () => {
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, [videoSrc]);

  React.useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  async function toggleFullscreen() {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Ignore fullscreen denial in headless contexts
    }
  }

  const aspectClass =
    settings.aspectRatio === "9:16"
      ? "aspect-[9/16] max-h-[340px]"
      : settings.aspectRatio === "1:1"
        ? "aspect-square max-h-[330px]"
        : settings.aspectRatio === "4:5"
          ? "aspect-[4/5] max-h-[340px]"
          : "aspect-video w-full max-w-[680px]";

  const filterCss = visualClip
    ? `brightness(${visualClip.color.brightness}%) contrast(${visualClip.color.contrast}%) saturate(${visualClip.color.saturation}%) sepia(${Math.max(
        0,
        visualClip.color.warmth
      )}%)`
    : undefined;

  const transformCss = visualClip
    ? `translate(${visualClip.positionX}px, ${visualClip.positionY}px) scale(${
        visualClip.scale / 100
      }) rotate(${visualClip.rotation}deg)`
    : undefined;

  let clipFadeOpacity = 1;
  if (visualClip) {
    const elapsed = Math.max(0, playheadSec - visualClip.startSec);
    const remaining = Math.max(0, visualClip.startSec + visualClip.durationSec - playheadSec);
    const fadeIn = visualClip.fadeInSec ?? 0;
    const fadeOut = visualClip.fadeOutSec ?? 0;
    if (fadeIn > 0.05 && elapsed < fadeIn) {
      clipFadeOpacity = Math.min(clipFadeOpacity, Math.max(0.15, elapsed / fadeIn));
    }
    if (fadeOut > 0.05 && remaining < fadeOut) {
      clipFadeOpacity = Math.min(clipFadeOpacity, Math.max(0.15, remaining / fadeOut));
    }
    clipFadeOpacity = Number(clipFadeOpacity.toFixed(2));
  }

  return (
    <section
      ref={containerRef}
      className="flex min-w-0 flex-col justify-between bg-[#090A0F] p-3"
    >
      {/* Monitor Header Info & Sequence Format Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-slate-200">Program Monitor</span>
          {onChangeAspectRatio ? (
            <select
              aria-label="Monitor aspect ratio"
              value={settings.aspectRatio}
              onChange={(e) => onChangeAspectRatio(e.target.value as AspectRatio)}
              className="h-6 rounded border border-slate-800 bg-[#121521] px-1.5 font-mono text-[10px] text-slate-200"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
              <option value="4:5">4:5</option>
            </select>
          ) : (
            <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px]">
              {settings.aspectRatio}
            </span>
          )}

          {onChangeResolution ? (
            <select
              aria-label="Monitor resolution"
              value={settings.resolution}
              onChange={(e) => onChangeResolution(e.target.value as "720p" | "1080p" | "4K")}
              className="h-6 rounded border border-slate-800 bg-[#121521] px-1.5 font-mono text-[10px] text-slate-200"
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p FHD</option>
              <option value="4K" disabled={!supports4k}>
                {supports4k ? "4K UHD" : "4K (Needs 4K source)"}
              </option>
            </select>
          ) : (
            <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px]">
              {settings.resolution}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span className="text-slate-400">{settings.fps} FPS</span>
          {visualClip?.effects?.length ? (
            <span className="rounded bg-[var(--brand-primary)]/20 px-1.5 py-0.5 text-indigo-300">
              {visualClip.effects[0]}
            </span>
          ) : null}
        </div>
      </div>

      {/* Canvas */}
      <div className="my-2 flex flex-1 items-center justify-center overflow-hidden">
        <div
          className={cn(
            "relative flex items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-black shadow-2xl",
            aspectClass
          )}
        >
          {visualClip ? (
            videoSrc ? (
              <video
                ref={videoRef}
                src={videoSrc}
                playsInline
                muted={isAudioMuted}
                className="h-full w-full object-contain transition-transform duration-75"
                style={{ filter: filterCss, transform: transformCss, opacity: clipFadeOpacity }}
              />
            ) : (
              <div
                className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-[#12162A] via-[#0B0D14] to-[#1A1330] p-6 text-center transition-transform duration-75"
                style={{ filter: filterCss, transform: transformCss, opacity: clipFadeOpacity }}
              >
                <BrandMark surface="dark" size={44} className="mb-2.5" />
                <p className="text-xs font-semibold text-white">{visualClip.title}</p>
                <p className="mt-1 font-mono text-[10px] text-slate-400">
                  {visualClip.kind.toUpperCase()} • {visualClip.color.lutPreset} •{" "}
                  {visualClip.scale}% scale
                </p>
              </div>
            )
          ) : (
            <p className="font-mono text-xs text-slate-600">No active video track at playhead</p>
          )}

          {/* V3 Overlay Layer */}
          {overlayClip ? (
            <div className="pointer-events-none absolute inset-3 rounded border border-sky-400/40 bg-sky-500/10 p-2 text-[10px] font-mono text-sky-200">
              OVERLAY: {overlayClip.title}
            </div>
          ) : null}

          {/* T1 Text Layer */}
          {textClip ? (
            <div className="pointer-events-none absolute left-4 bottom-12 rounded bg-black/75 px-3 py-1.5 text-left backdrop-blur-sm">
              <p className="text-xs font-bold text-white">
                {textClip.subtitleText || textClip.title}
              </p>
            </div>
          ) : null}

          {/* C1 Captions Layer — renders Step 9C styles (Modern, Bold, Minimal, Karaoke, Word-by-word, Professional) */}
          {captionClip ? (
            <div
              className={cn(
                "pointer-events-none absolute left-1/2 max-w-[90%] -translate-x-1/2 rounded px-3 py-1 text-center font-medium transition-all",
                captionStyle?.position === "top"
                  ? "top-3"
                  : captionStyle?.position === "middle"
                    ? "top-1/2 -translate-y-1/2"
                    : "bottom-3"
              )}
              style={{
                color: captionStyle?.text_color ?? "#FFFFFF",
                backgroundColor: captionStyle?.background_color ?? "rgba(9, 10, 15, 0.82)",
                fontFamily: captionStyle?.font_family ?? "Inter",
                fontSize: `${Math.min(34, Math.max(11, (captionStyle?.font_size ?? 22) * 0.72))}px`,
                textShadow: captionStyle?.shadow ?? "0 2px 8px rgba(0,0,0,0.7)",
                WebkitTextStroke:
                  (captionStyle?.stroke_width ?? 0) > 0
                    ? `${captionStyle?.stroke_width}px ${captionStyle?.stroke_color ?? "#000000"}`
                    : undefined,
              }}
            >
              {captionStyle?.preset === "Karaoke" || captionStyle?.mode === "karaoke" ? (
                <span>
                  {(captionClip.subtitleText || captionClip.title)
                    .split(" ")
                    .map((word, idx, arr) => {
                      const ratio =
                        (playheadSec - captionClip.startSec) /
                        Math.max(0.2, captionClip.durationSec);
                      const activeIdx = Math.floor(ratio * arr.length);
                      return (
                        <span
                          key={`${word}-${idx}`}
                          className={
                            idx <= activeIdx ? "text-amber-300 font-bold" : "opacity-65"
                          }
                        >
                          {word}{" "}
                        </span>
                      );
                    })}
                </span>
              ) : (
                captionClip.subtitleText || captionClip.title
              )}
            </div>
          ) : null}

          {/* Audio Indicator */}
          {visualClip?.noiseReduction ? (
            <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
              <Volume2 className="h-3 w-3" />
              Denoise ON
            </span>
          ) : null}
        </div>
      </div>

      {/* Direct Monitor Seek Scrubber + Transport Bar */}
      <div className="space-y-1.5">
        <input
          type="range"
          aria-label="Monitor timeline seek"
          min={0}
          max={Math.max(1, totalDurationSec)}
          step={0.05}
          value={Math.min(Math.max(0, playheadSec), Math.max(1, totalDurationSec))}
          onChange={(e) => onSeek(Number(e.target.value))}
          className="h-1 w-full cursor-pointer accent-[var(--brand-primary)]"
        />

        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-1.5"
          style={{
            backgroundColor: "var(--studio-panel)",
            borderColor: "var(--studio-border)",
          }}
        >
        <div className="flex items-center gap-1.5 font-mono text-xs text-slate-200">
          <span data-testid="monitor-timecode" className="text-[var(--brand-primary)] font-semibold">
            {formatTimecode(playheadSec, settings.fps)}
          </span>
          <span className="text-slate-600">/</span>
          <span className="text-slate-400">{formatTimecode(totalDurationSec, settings.fps)}</span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Jump to start"
            onClick={() => onSeek(0)}
            className="rounded p-1.5 text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <SkipBack className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-3 py-1 text-xs font-semibold text-white hover:bg-[var(--brand-primary-hover)]"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? "Pause" : "Play"}
          </button>
          <button
            type="button"
            aria-label="Step forward 1 second"
            onClick={() => onSeek(Math.min(totalDurationSec, playheadSec + 1))}
            className="rounded p-1.5 text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          <select
            aria-label="Playback speed"
            value={playbackSpeed}
            onChange={(e) => onChangeSpeed(Number(e.target.value))}
            className="h-7 rounded border border-slate-800 bg-[#0B0D14] px-1.5 font-mono text-[11px] text-slate-200"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2x</option>
          </select>

          <select
            aria-label="Preview resolution"
            value={settings.previewQuality}
            onChange={(e) => onChangePreviewResolution(e.target.value as PreviewResolution)}
            className="h-7 rounded border border-slate-800 bg-[#0B0D14] px-1.5 font-mono text-[11px] text-slate-200"
          >
            <option value="Full">Full</option>
            <option value="1/2">1/2</option>
            <option value="1/4">1/4</option>
          </select>

          <button
            type="button"
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen preview"}
            onClick={() => void toggleFullscreen()}
            className="rounded p-1.5 text-slate-300 hover:bg-white/5 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
        </div>
      </div>
    </section>
  );
}
