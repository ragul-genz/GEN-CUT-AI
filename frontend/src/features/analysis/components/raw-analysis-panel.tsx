"use client";

import * as React from "react";
import {
  Activity,
  AudioWaveform,
  CheckCircle2,
  Film,
  Layers,
  Mic,
  Move,
  Scissors,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { RawFootageAnalysis } from "@/services/analysis.service";

interface RawAnalysisPanelProps {
  analysis: RawFootageAnalysis;
  aiConnected: boolean;
}

export function RawAnalysisPanel({ analysis, aiConnected }: RawAnalysisPanelProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Film className="h-4 w-4 text-[var(--brand-primary)]" />
            RAW Footage Analysis
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            FFprobe stream diagnostics combined with speech, silence, motion, and B-roll slots.
          </p>
        </div>
        <Badge variant={aiConnected ? "success" : "warning"}>
          {aiConnected ? "AI Verified" : "FFprobe + Preview Schema"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Probed Container Telemetry */}
        {analysis.probed_clips.length > 0 ? (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
              Uploaded Source Streams ({analysis.probed_clips.length})
            </p>
            <div className="grid gap-3 md:grid-cols-2">
              {analysis.probed_clips.map((clip, i) => (
                <div
                  key={`${clip.filename}-${i}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono font-semibold">{clip.filename}</p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--muted-foreground)]">
                      {clip.width}×{clip.height} • {clip.fps} fps • {clip.duration_seconds.toFixed(1)}s • {clip.codec}
                    </p>
                  </div>
                  <Badge variant={clip.ffprobe_verified ? "success" : "outline"}>
                    {clip.ffprobe_verified ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" />
                        FFprobe
                      </>
                    ) : (
                      "Metadata"
                    )}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* 1. Scene Detection & 2. Speech Recognition */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Layers className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Scene Detection
            </p>
            <div className="space-y-2">
              {analysis.scene_detection.map((scene, idx) => (
                <div
                  key={`${scene.clip}-${idx}`}
                  className="flex items-center justify-between rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
                >
                  <span className="truncate font-mono font-medium">{scene.clip}</span>
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {scene.segments} cuts ({scene.resolution})
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-semibold">
                <Mic className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
                Speech Recognition
              </p>
              <Badge variant={aiConnected ? "success" : "outline"} className="text-[10px]">
                {analysis.speech_recognition.engine_status}
              </Badge>
            </div>
            <div className="space-y-2">
              {analysis.speech_recognition.segments.map((seg, idx) => (
                <div
                  key={`${seg.clip}-${idx}`}
                  className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
                >
                  <p className="font-mono text-[11px] font-semibold">
                    {seg.clip} ({seg.start} – {seg.end})
                  </p>
                  <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                    {seg.preview_note}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Important Moments, 4. Silence Detection, 5. Audio Quality */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <Activity className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Important Moments
            </p>
            {analysis.important_moments.map((mom, idx) => (
              <div
                key={`${mom.clip}-${idx}`}
                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
              >
                <p className="font-semibold">{mom.label}</p>
                <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {mom.clip} @ {mom.timestamp}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <VolumeX className="h-3.5 w-3.5 text-[var(--warning)]" />
              Silence Detection
            </p>
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
              Threshold: &gt; {analysis.silence_detection.threshold_ms}ms dead air
            </p>
            {analysis.silence_detection.windows.map((w, idx) => (
              <div
                key={`${w.clip}-${idx}`}
                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
              >
                <p className="font-mono text-[11px] font-semibold">{w.window}</p>
                <p className="text-[11px] text-[var(--muted-foreground)]">{w.action}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <AudioWaveform className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              Audio Quality
            </p>
            <p className="font-mono font-semibold">
              {analysis.audio_quality.streams_with_audio}/{analysis.audio_quality.total_clips} clips with audio ({analysis.audio_quality.ffprobe_channels} ch)
            </p>
            <p className="text-[var(--muted-foreground)]">
              Target: {analysis.audio_quality.recommended_target}
            </p>
          </div>
        </div>

        {/* 6. Movement Detection & 7. B-roll Opportunities */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <Move className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Movement Detection
            </p>
            {analysis.movement_detection.map((m, idx) => (
              <div
                key={`${m.clip}-${idx}`}
                className="flex items-center justify-between rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
              >
                <span className="truncate font-mono">{m.clip}</span>
                <span className="font-medium text-[var(--foreground)]">{m.motion_class}</span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <Scissors className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              B-roll Opportunities
            </p>
            {analysis.broll_opportunities.map((op, idx) => (
              <div
                key={`${op.clip}-${idx}`}
                className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
              >
                <p className="font-mono text-[11px] font-semibold">
                  {op.clip} ({op.window})
                </p>
                <p className="text-[11px] text-[var(--muted-foreground)]">{op.suggestion}</p>
              </div>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
