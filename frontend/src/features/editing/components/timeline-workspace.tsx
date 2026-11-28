"use client";

import * as React from "react";
import { Layers, Play, Scissors, Sliders, Volume2 } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";

export function TimelineWorkspace({ projectId }: { projectId: string }) {
  const [isPlaying, setIsPlaying] = React.useState(false);

  return (
    <div className="grid h-[calc(100vh-3.5rem)] grid-rows-[1fr_240px]">
      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr_300px]">
        {/* Media Bin */}
        <section
          className="hidden border-r p-4 lg:block"
          style={{
            backgroundColor: "var(--studio-panel)",
            borderColor: "var(--studio-border)",
          }}
        >
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Layers className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            Project Bin
          </div>
          <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-xs text-slate-400">
            Ingest pipeline ready for S3 / FFprobe proxy generation (Phase 3).
          </div>
        </section>

        {/* Program Monitor */}
        <section className="flex flex-col items-center justify-center p-6">
          <div className="flex aspect-video w-full max-w-3xl flex-col items-center justify-center rounded-2xl border border-slate-800 bg-black/70 p-6 text-center shadow-2xl">
            <BrandMark surface="dark" size={52} className="mb-3" />
            <p className="text-sm font-semibold text-white">
              Program Canvas — {projectId}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Every Frame. Perfectly Crafted.
            </p>
            <div className="mt-5 flex items-center gap-3">
              <Button
                size="sm"
                variant="gradient"
                onClick={() => setIsPlaying((prev) => !prev)}
              >
                <Play className="h-4 w-4" />
                {isPlaying ? "Pause Preview" : "Play Preview"}
              </Button>
              <span className="font-mono text-xs text-slate-400">
                00:00:00:00 / 00:01:14:00
              </span>
            </div>
          </div>
        </section>

        {/* Inspector */}
        <section
          className="hidden border-l p-4 lg:block"
          style={{
            backgroundColor: "var(--studio-panel)",
            borderColor: "var(--studio-border)",
          }}
        >
          <div className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Sliders className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
            Frame Inspector
          </div>
          <div className="space-y-3 text-xs text-slate-300">
            <div className="rounded-xl bg-white/5 p-3">
              <p className="text-slate-400">Resolution</p>
              <p className="mt-0.5 font-mono font-semibold">1920 × 1080 (16:9)</p>
            </div>
            <div className="rounded-xl bg-white/5 p-3">
              <p className="text-slate-400">Render Engine</p>
              <p className="mt-0.5 font-mono font-semibold">FFmpeg / Celery Worker</p>
            </div>
          </div>
        </section>
      </div>

      {/* Multi-Track Timeline */}
      <section
        className="border-t p-4"
        style={{
          backgroundColor: "var(--studio-panel-alt)",
          borderColor: "var(--studio-border)",
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-300">
            <Scissors className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            Multi-Track Timeline
          </div>
          <span className="font-mono text-xs text-slate-400">30 FPS • Timecode Ready</span>
        </div>

        <div className="space-y-2">
          <div className="flex h-12 items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3">
            <span className="w-16 font-mono text-xs text-slate-400">V1</span>
            <div className="h-7 w-1/2 rounded border-l-2 border-[#4B4DFF] bg-[#1F2442] px-3 py-1 text-xs font-medium text-slate-100">
              Main Sequence Track
            </div>
          </div>
          <div className="flex h-12 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3">
            <span className="flex w-16 items-center gap-1 font-mono text-xs text-slate-400">
              <Volume2 className="h-3 w-3" /> A1
            </span>
            <div className="h-7 w-2/3 rounded-lg bg-indigo-500/25 px-3 py-1 text-xs font-medium text-indigo-200">
              Master Dialogue & Audio Bed
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
