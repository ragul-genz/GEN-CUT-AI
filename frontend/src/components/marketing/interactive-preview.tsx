"use client";

import * as React from "react";
import { Pause, Play, Scissors, SlidersHorizontal, Volume2 } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PreviewMode = "reference" | "broll" | "audio" | "color";

const MODE_DETAILS: Record<
  PreviewMode,
  {
    label: string;
    timecode: string;
    badge: string;
    note: string;
    v1Label: string;
    v2Label: string;
    audioMetric: string;
    gradeProfile: string;
  }
> = {
  reference: {
    label: "Reference Cut",
    timecode: "00:01:14:08",
    badge: "PACING MATCHED",
    note: "Trimmed 18 dead-air pauses and matched 2.4s average shot cadence from benchmark reference.",
    v1Label: "A-Roll Master (Tight Cut)",
    v2Label: "Intro Hook Overlay",
    audioMetric: "-14.0 LUFS",
    gradeProfile: "Rec.709 Neutral",
  },
  broll: {
    label: "B-Roll Sync",
    timecode: "00:01:28:19",
    badge: "3 CUTAWAYS PLACED",
    note: "Aligned contextual B-roll clips on V2 using semantic transcript timestamps and J-cut leads.",
    v1Label: "A-Roll Interview Stem",
    v2Label: "B-Roll: Studio Lens + Rig",
    audioMetric: "-14.0 LUFS",
    gradeProfile: "Matched Exposure",
  },
  audio: {
    label: "Noise Removal",
    timecode: "00:00:42:04",
    badge: "-28 DB NOISE FLOOR",
    note: "Removed room HVAC hum and reflections while preserving crisp vocal presence.",
    v1Label: "A-Roll Dialogue Cam A",
    v2Label: "Lower Third Graphic",
    audioMetric: "-14.0 LUFS Clean",
    gradeProfile: "Rec.709 Neutral",
  },
  color: {
    label: "Color Grading",
    timecode: "00:02:03:11",
    badge: "FILM LUT APPLIED",
    note: "Converted camera Log footage to balanced Rec.709 with protected skin tones.",
    v1Label: "A-Roll Graded 10-bit",
    v2Label: "B-Roll Matched Grade",
    audioMetric: "-14.0 LUFS",
    gradeProfile: "Kodak 2383 Studio",
  },
};

export function InteractiveProductPreview() {
  const [mode, setMode] = React.useState<PreviewMode>("reference");
  const [playing, setPlaying] = React.useState(false);
  const [splitPercent, setSplitPercent] = React.useState(52);

  const current = MODE_DETAILS[mode];

  return (
    <div id="product-preview" className="space-y-12">
      {/* Interactive Workstation Preview */}
      <div className="overflow-hidden rounded-xl border border-[#222638] bg-[#090A0F] text-slate-200 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#222638] bg-[#10121A] px-4 py-3">
          <div className="flex items-center gap-3">
            <BrandMark surface="dark" size={22} />
            <span className="font-mono text-xs font-medium text-white">
              product_launch_cut_v2.proj
            </span>
            <span className="rounded border border-[#2A304A] bg-[#151824] px-2 py-0.5 font-mono text-[10px] text-[#818CF8]">
              {current.badge}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(Object.keys(MODE_DETAILS) as PreviewMode[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setMode(key)}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  mode === key
                    ? "bg-[#4B4DFF] text-white"
                    : "text-slate-400 hover:bg-white/5 hover:text-white"
                )}
              >
                {MODE_DETAILS[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid lg:grid-cols-[1fr_290px]">
          <div className="p-5 space-y-4">
            {/* Program Monitor */}
            <div className="relative flex aspect-video flex-col justify-between overflow-hidden rounded-lg border border-[#222638] bg-[#06070B] p-5">
              <div className="flex items-center justify-between font-mono text-[11px] text-slate-400">
                <span>PROGRAM MONITOR • 1920×1080</span>
                <span className="text-white">{current.timecode}</span>
              </div>

              <div className="my-auto flex flex-col items-center justify-center gap-3 text-center">
                <BrandMark surface="dark" size={48} />
                <p className="max-w-md text-sm font-medium text-slate-200">
                  {current.note}
                </p>
              </div>

              <div className="flex items-center justify-between border-t border-[#1D2132] pt-3">
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  onClick={() => setPlaying((p) => !p)}
                >
                  {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  {playing ? "Pause Sequence" : "Preview Sequence"}
                </Button>
                <span className="font-mono text-[11px] text-slate-400">
                  {playing ? "PLAYING 60 FPS PROXY" : "STANDBY • FFmpeg READY"}
                </span>
              </div>
            </div>

            {/* Multi-Track Strip */}
            <div className="space-y-2 rounded-lg border border-[#222638] bg-[#10121A] p-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Scissors className="h-3 w-3 text-[#4B4DFF]" />
                  MULTI-TRACK TIMELINE
                </span>
                <span>00:00 — 02:30</span>
              </div>
              <div className="flex h-7 items-center gap-2 rounded bg-[#090A0F] px-2">
                <span className="w-7 font-mono text-[10px] text-slate-500">V2</span>
                <div className="ml-16 h-4 w-1/3 rounded-sm border-l-2 border-[#6D3DFF] bg-[#241E42] px-2 text-[10px] leading-4 text-slate-200">
                  {current.v2Label}
                </div>
              </div>
              <div className="flex h-7 items-center gap-2 rounded bg-[#090A0F] px-2">
                <span className="w-7 font-mono text-[10px] text-slate-500">V1</span>
                <div className="h-4 w-4/5 rounded-sm border-l-2 border-[#4B4DFF] bg-[#1D2240] px-2 text-[10px] leading-4 text-slate-200">
                  {current.v1Label}
                </div>
              </div>
              <div className="flex h-7 items-center gap-2 rounded bg-[#090A0F] px-2">
                <span className="flex w-7 items-center gap-0.5 font-mono text-[10px] text-slate-500">
                  <Volume2 className="h-2.5 w-2.5" /> A1
                </span>
                <div className="h-4 w-4/5 rounded-sm border-l-2 border-emerald-500 bg-[#142621] px-2 text-[10px] leading-4 text-emerald-200">
                  Dialogue Master ({current.audioMetric})
                </div>
              </div>
            </div>
          </div>

          {/* Telemetry Inspector */}
          <aside className="border-t border-[#222638] bg-[#10121A] p-5 lg:border-l lg:border-t-0">
            <div className="mb-4 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[#818CF8]" />
              Sequence Inspector
            </div>
            <dl className="space-y-3 text-xs">
              <div className="rounded-lg border border-[#222638] bg-[#141722] p-3">
                <dt className="text-slate-400">Audio Loudness</dt>
                <dd className="mt-1 font-mono font-semibold text-white">{current.audioMetric}</dd>
              </div>
              <div className="rounded-lg border border-[#222638] bg-[#141722] p-3">
                <dt className="text-slate-400">Color Pipeline</dt>
                <dd className="mt-1 font-mono font-semibold text-white">{current.gradeProfile}</dd>
              </div>
              <div className="rounded-lg border border-[#222638] bg-[#141722] p-3">
                <dt className="text-slate-400">Render Engine</dt>
                <dd className="mt-1 font-mono font-semibold text-white">FFmpeg / Celery Worker</dd>
              </div>
            </dl>
          </aside>
        </div>
      </div>

      {/* RAW to Final Interactive Before / After Comparison */}
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
              RAW TO FINAL SHOWCASE
            </p>
            <h3 className="mt-1 text-2xl font-bold tracking-tight">
              Before & After Comparison
            </h3>
            <p className="mt-1 text-sm text-[var(--muted-foreground)]">
              Drag the wipe control to compare unedited camera RAW footage against the finished GEN CUT AI master.
            </p>
          </div>
          <span className="font-mono text-xs text-[var(--muted-foreground)]">
            SPLIT WIPE: {splitPercent}%
          </span>
        </div>

        <div className="relative h-64 overflow-hidden rounded-xl border border-[#222638] bg-[#090A0F] sm:h-72">
          {/* After (Final Master) Layer */}
          <div className="absolute inset-0 flex items-center justify-end bg-gradient-to-br from-[#0F1222] via-[#13172C] to-[#1D1635] p-6 sm:p-10">
            <div className="max-w-xs space-y-2 text-right">
              <span className="inline-block rounded border border-[#4B4DFF]/40 bg-[#4B4DFF]/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#A5B4FC]">
                AFTER — FINAL MASTER
              </span>
              <p className="text-base font-semibold text-white">
                02:18 Tight Sequence • 10-bit Graded
              </p>
              <p className="font-mono text-xs text-slate-300">
                Dead air removed • -14 LUFS voice • 3 B-roll cutaways synced
              </p>
            </div>
          </div>

          {/* Before (RAW) Clipped Layer */}
          <div
            className="absolute inset-y-0 left-0 flex items-center overflow-hidden bg-[#1E2026] p-6 sm:p-10"
            style={{ width: `${splitPercent}%` }}
          >
            <div className="min-w-[240px] max-w-xs space-y-2">
              <span className="inline-block rounded border border-slate-600 bg-slate-800 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-300">
                BEFORE — CAMERA RAW
              </span>
              <p className="text-base font-semibold text-slate-200">
                14:40 Uncut Takes • Flat Log
              </p>
              <p className="font-mono text-xs text-slate-400">
                Silence gaps • -24 dB room noise • Unbalanced exposure
              </p>
            </div>
          </div>

          {/* Divider Line */}
          <div
            className="pointer-events-none absolute inset-y-0 w-0.5 bg-white"
            style={{ left: `${splitPercent}%` }}
          />
        </div>

        <div className="mt-4 flex items-center gap-4">
          <span className="font-mono text-xs text-[var(--muted-foreground)]">RAW</span>
          <input
            type="range"
            min={10}
            max={90}
            value={splitPercent}
            onChange={(e) => setSplitPercent(Number(e.target.value))}
            aria-label="Before and after comparison slider"
            className="h-1.5 w-full cursor-pointer accent-[var(--brand-primary)]"
          />
          <span className="font-mono text-xs font-semibold text-[var(--brand-primary)]">FINAL</span>
        </div>
      </div>
    </div>
  );
}
