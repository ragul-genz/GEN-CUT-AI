"use client";

import * as React from "react";
import {
  Activity,
  Camera,
  Captions,
  Clapperboard,
  Clock,
  Film,
  Layers,
  Music,
  Palette,
  SlidersHorizontal,
  Type,
  Volume2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ReferenceAnalysis } from "@/services/analysis.service";

interface ReferenceAnalysisPanelProps {
  analysis: ReferenceAnalysis;
  aiConnected: boolean;
}

export function ReferenceAnalysisPanel({
  analysis,
  aiConnected,
}: ReferenceAnalysisPanelProps) {
  const modeLabel = aiConnected ? "AI Verified" : "Preview Schema";
  const modeVariant = aiConnected ? "success" : "warning";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Clapperboard className="h-4 w-4 text-[var(--brand-primary)]" />
            Reference Video Analysis
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            11 structural & stylistic dimensions extracted as the pacing benchmark.
          </p>
        </div>
        <Badge variant={modeVariant}>{modeLabel}</Badge>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* 1. Scene Breakdown */}
        <div className="space-y-2.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
            <Layers className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            Scene Breakdown
          </p>
          <div className="grid gap-3 md:grid-cols-3">
            {analysis.scene_breakdown.map((seg) => (
              <div
                key={`${seg.label}-${seg.start_time}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{seg.label}</span>
                  <span className="font-mono text-[11px] text-[var(--brand-primary)]">
                    {seg.start_time} – {seg.end_time}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed text-[var(--muted-foreground)]">
                  {seg.summary}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* 2. Cut Timing & 3. Editing Pace */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <Clock className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Cut Timing
            </p>
            <div className="grid grid-cols-3 gap-2 pt-1 font-mono">
              <div className="rounded-lg bg-[var(--surface-subtle)] p-2.5">
                <p className="text-[10px] text-[var(--muted-foreground)]">Average</p>
                <p className="mt-0.5 font-semibold">
                  {analysis.cut_timing.average_shot_length_seconds}s
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-subtle)] p-2.5">
                <p className="text-[10px] text-[var(--muted-foreground)]">Fastest</p>
                <p className="mt-0.5 font-semibold">
                  {analysis.cut_timing.fastest_cut_seconds}s
                </p>
              </div>
              <div className="rounded-lg bg-[var(--surface-subtle)] p-2.5">
                <p className="text-[10px] text-[var(--muted-foreground)]">Slowest</p>
                <p className="mt-0.5 font-semibold">
                  {analysis.cut_timing.slowest_cut_seconds}s
                </p>
              </div>
            </div>
            <p className="text-[var(--muted-foreground)]">
              Rule: {analysis.cut_timing.beat_alignment}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2">
            <p className="flex items-center gap-1.5 font-semibold">
              <Activity className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              Editing Pace
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Badge variant="default">{analysis.editing_pace.profile}</Badge>
              <Badge variant="outline" className="font-mono">
                {analysis.editing_pace.cuts_per_minute} cuts/min
              </Badge>
              <Badge variant="outline" className="font-mono">
                {analysis.editing_pace.target_fps} fps
              </Badge>
            </div>
            <p className="text-[var(--muted-foreground)]">
              Curve: {analysis.editing_pace.energy_curve}
            </p>
          </div>
        </div>

        {/* 4. Transition Types & 5. Camera Movements */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Transition Types
            </p>
            <div className="space-y-2">
              {analysis.transition_types.map((item) => (
                <div
                  key={item.type}
                  className="flex items-center justify-between gap-3 rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
                >
                  <div>
                    <p className="font-medium">{item.type}</p>
                    <p className="text-[11px] text-[var(--muted-foreground)]">{item.usage}</p>
                  </div>
                  <span className="font-mono font-semibold text-[var(--brand-primary)]">
                    {item.share_percent}%
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-2.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Camera className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              Camera Movements
            </p>
            <div className="space-y-2">
              {analysis.camera_movements.map((cam) => (
                <div
                  key={cam.movement}
                  className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2"
                >
                  <p className="font-medium">{cam.movement}</p>
                  <p className="text-[11px] text-[var(--muted-foreground)]">{cam.frequency}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 6. B-roll Placement & 7. Text Animation & 8. Color Grading */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Film className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              B-roll Placement
            </p>
            <p className="font-mono text-sm font-bold">
              {analysis.broll_placement.target_coverage_percent}% Target Coverage
            </p>
            <p className="text-[var(--muted-foreground)]">
              {analysis.broll_placement.placement_rule}
            </p>
            <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
              Window: {analysis.broll_placement.preferred_duration_seconds}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Type className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Text Animation
            </p>
            <p className="font-medium">{analysis.text_animation.headline_preset}</p>
            <p className="text-[var(--muted-foreground)]">
              Safe zone: {analysis.text_animation.safe_zone}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Palette className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              Color Grading
            </p>
            <p className="font-medium">{analysis.color_grading.profile}</p>
            <p className="text-[var(--muted-foreground)]">
              Exposure: {analysis.color_grading.exposure_bias} • Saturation: {analysis.color_grading.saturation}
            </p>
          </div>
        </div>

        {/* 9. Music Sync, 10. Sound Effects, 11. Subtitle Style */}
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Music className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Music Synchronization
            </p>
            <p className="font-mono font-semibold">
              {analysis.music_synchronization.estimated_tempo_bpm} BPM • Duck {analysis.music_synchronization.ducking_target_db} dB
            </p>
            <p className="text-[var(--muted-foreground)]">
              {analysis.music_synchronization.sync_strategy}
            </p>
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Volume2 className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Sound Effects
            </p>
            {analysis.sound_effects.map((sfx) => (
              <div key={sfx.cue} className="flex items-center justify-between text-[11px]">
                <span className="font-medium">{sfx.cue}</span>
                <span className="font-mono text-[var(--muted-foreground)]">{sfx.level_db} dB</span>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[var(--border)] p-4 text-xs space-y-1.5">
            <p className="flex items-center gap-1.5 font-semibold">
              <Captions className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
              Subtitle Style
            </p>
            <p className="font-medium">{analysis.subtitle_style.preset}</p>
            <p className="text-[var(--muted-foreground)]">
              Grouping: {analysis.subtitle_style.word_grouping}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
