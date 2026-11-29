"use client";

import * as React from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  History,
  Palette,
  RotateCcw,
  Sliders,
  Trash2,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type {
  SceneItem,
  TranscriptSegment,
} from "@/services/ai-engine.service";
import type { Step9cCaptionStyle, Step9cSegment } from "@/services/speech-captions.service";
import type { TimelineRevision } from "@/services/timeline.service";
import { cn } from "@/lib/utils";
import type {
  AssistantProposal,
  SequenceSettings,
  TimelineClip,
  TimelineDocument,
  TransitionType,
} from "../types";
import { AiBrainPanel } from "./ai-brain-panel";
import { AiEnginePanel, type AiSubModule } from "./ai-engine-panel";

export type RightPanelTab = "inspector" | "ai_engine" | "assistant" | "history";

const TRANSITION_OPTIONS: TransitionType[] = [
  "None",
  "Cross Dissolve",
  "Whip Pan",
  "J-Cut",
  "Dip to Black",
];

const LUT_OPTIONS = [
  "Neutral Rec.709",
  "Cinematic Teal & Amber",
  "Filmic High Contrast",
  "Soft Studio Warm",
  "Reference Match LUT",
];

interface RightInspectorPanelProps {
  activeTab: RightPanelTab;
  onTabChange: (tab: RightPanelTab) => void;
  selectedClip: TimelineClip | null;
  onUpdateClip: (clipId: string, updater: (clip: TimelineClip) => TimelineClip, commitHistory?: boolean) => void;
  onDeleteClip: (clipId: string) => void;
  // AI Assistant
  onProposeAssistantCommand: (command: string) => void;
  pendingProposal: AssistantProposal | null;
  onApplyProposal: () => void;
  onDiscardProposal: () => void;
  assistantHistory: string[];
  prefillBrainCommand?: { text: string; nonce: number } | null;
  // Revisions
  revisions: TimelineRevision[];
  onRestoreRevision: (revisionId: string) => void;
  restoringRevisionId: string | null;
  // Step 09 AI Engine Props
  projectId: string;
  isPersisted: boolean;
  primaryObjectKey?: string;
  playheadSec: number;
  settings: SequenceSettings;
  clips: TimelineClip[];
  requestedEngineTab?: { tab: AiSubModule; nonce: number } | null;
  captionStyle?: Partial<Step9cCaptionStyle>;
  onWaveformExtracted: (peaks: number[]) => void;
  onScenesExtracted?: (scenes: SceneItem[]) => void;
  onAudioExtracted?: (audioKey: string | null) => void;
  onTranscriptUpdated?: (segments: Step9cSegment[]) => void;
  onApplySilenceRemoval: (keepSegments: Array<{ start: number; end: number; duration: number }>) => void;
  onApplyCaptionsToTimeline: (
    segments: Array<TranscriptSegment | Step9cSegment>,
    style: Partial<Step9cCaptionStyle>,
    commitHistory?: boolean
  ) => void;
  onApplyScenesToTimeline: (scenes: SceneItem[]) => void;
  onSeekTo: (sec: number) => void;
  onCaptionStyleChange: (style: Partial<Step9cCaptionStyle>) => void;
  onApplyBrainTimeline: (nextTimeline: Partial<TimelineDocument>, label: string) => void;
  onOpenCaptionEditor?: () => void;
  onRequestConfirm?: (opts: {
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => void;
}

function SliderRow({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-slate-400">{label}</span>
        <span className="font-mono text-slate-200">
          {value}
          {unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-[var(--brand-primary)]"
      />
    </div>
  );
}

export function RightInspectorPanel({
  activeTab,
  onTabChange,
  selectedClip,
  onUpdateClip,
  onDeleteClip,
  onProposeAssistantCommand,
  pendingProposal,
  onApplyProposal,
  onDiscardProposal,
  assistantHistory,
  prefillBrainCommand,
  revisions,
  onRestoreRevision,
  restoringRevisionId,
  projectId,
  isPersisted,
  primaryObjectKey,
  playheadSec,
  settings,
  clips,
  requestedEngineTab,
  captionStyle,
  onWaveformExtracted,
  onScenesExtracted,
  onAudioExtracted,
  onTranscriptUpdated,
  onApplySilenceRemoval,
  onApplyCaptionsToTimeline,
  onApplyScenesToTimeline,
  onSeekTo,
  onCaptionStyleChange,
  onApplyBrainTimeline,
  onOpenCaptionEditor,
  onRequestConfirm,
}: RightInspectorPanelProps) {
  const [customEffectInput, setCustomEffectInput] = React.useState("");

  function addEffectToClip(effectName: string) {
    if (!selectedClip || !effectName.trim()) return;
    onUpdateClip(
      selectedClip.id,
      (c) => ({
        ...c,
        effects: Array.from(new Set([...c.effects, effectName.trim()])),
      }),
      true
    );
  }

  return (
    <aside
      className="flex min-h-[280px] flex-col border-t lg:min-h-0 lg:border-l lg:border-t-0"
      style={{
        backgroundColor: "var(--studio-panel)",
        borderColor: "var(--studio-border)",
      }}
    >
      {/* Top Panel Tabs */}
      <div
        className="grid grid-cols-4 border-b p-1 text-[10px]"
        style={{ borderColor: "var(--studio-border)" }}
      >
        {(
          [
            { id: "inspector", label: "Inspector", icon: Sliders },
            { id: "ai_engine", label: "AI Engine", icon: Activity },
            { id: "assistant", label: "AI Assistant", icon: Wand2 },
            { id: "history", label: "Revisions", icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "flex items-center justify-center gap-1 rounded px-2 py-1.5 font-medium transition-colors",
                active
                  ? "bg-[var(--brand-primary)]/20 text-white"
                  : "text-slate-400 hover:text-slate-200"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 text-xs">
        {activeTab === "inspector" ? (
          selectedClip ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{selectedClip.title}</p>
                  <p className="font-mono text-[10px] text-slate-400">
                    {selectedClip.startSec.toFixed(2)}s • {selectedClip.durationSec.toFixed(2)}s
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Delete selected clip"
                  onClick={() => onDeleteClip(selectedClip.id)}
                  className="rounded p-1.5 text-slate-400 hover:bg-red-500/15 hover:text-red-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Text / Captions Content & Settings */}
              {selectedClip.kind === "text" || selectedClip.kind === "captions" ? (
                <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      Caption Settings &amp; Copy
                    </p>
                    {onOpenCaptionEditor ? (
                      <button
                        type="button"
                        onClick={onOpenCaptionEditor}
                        className="text-[10px] text-indigo-300 hover:underline"
                      >
                        Full Caption Editor
                      </button>
                    ) : null}
                  </div>
                  <input
                    aria-label="On-screen subtitle text"
                    value={selectedClip.subtitleText ?? ""}
                    onChange={(e) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        subtitleText: e.target.value,
                      }))
                    }
                    placeholder="Enter text or subtitle line..."
                    className="h-8 w-full rounded border border-slate-800 bg-[#141722] px-2 text-xs text-white"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[10px] text-slate-400">Position</label>
                      <select
                        aria-label="Inspector caption position"
                        value={captionStyle?.position ?? "bottom"}
                        onChange={(e) =>
                          onCaptionStyleChange({
                            ...(captionStyle ?? {}),
                            position: e.target.value as "bottom" | "middle" | "top",
                          })
                        }
                        className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                      >
                        <option value="bottom">Bottom</option>
                        <option value="middle">Middle</option>
                        <option value="top">Top</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-slate-400">Animation</label>
                      <select
                        aria-label="Inspector caption animation"
                        value={captionStyle?.animation ?? "fade"}
                        onChange={(e) =>
                          onCaptionStyleChange({
                            ...(captionStyle ?? {}),
                            animation: e.target.value as Step9cCaptionStyle["animation"],
                          })
                        }
                        className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                      >
                        <option value="fade">Fade</option>
                        <option value="pop">Pop</option>
                        <option value="typewriter">Typewriter</option>
                        <option value="karaoke-sweep">Karaoke</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                  </div>
                  <SliderRow
                    label="Caption Font Size"
                    value={captionStyle?.font_size ?? 22}
                    min={14}
                    max={48}
                    unit="px"
                    onChange={(val) =>
                      onCaptionStyleChange({ ...(captionStyle ?? {}), font_size: val })
                    }
                  />
                </div>
              ) : null}

              {/* Transform: Position, Scale, Rotation */}
              <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Transform & Motion
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400">Position X</label>
                    <input
                      type="number"
                      aria-label="Position X"
                      value={selectedClip.positionX}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          positionX: Number(e.target.value),
                        }))
                      }
                      className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-2 font-mono text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Position Y</label>
                    <input
                      type="number"
                      aria-label="Position Y"
                      value={selectedClip.positionY}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          positionY: Number(e.target.value),
                        }))
                      }
                      className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-2 font-mono text-xs text-white"
                    />
                  </div>
                </div>
                <SliderRow
                  label="Scale"
                  value={selectedClip.scale}
                  min={50}
                  max={250}
                  unit="%"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, scale: val }))
                  }
                />
                <SliderRow
                  label="Rotation"
                  value={selectedClip.rotation}
                  min={-180}
                  max={180}
                  unit="°"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, rotation: val }))
                  }
                />
                <SliderRow
                  label="Speed"
                  value={selectedClip.speed}
                  min={0.25}
                  max={4}
                  step={0.25}
                  unit="x"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, speed: val }))
                  }
                />
              </div>

              {/* Audio: Volume & Clarity */}
              <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Volume2 className="h-3 w-3 text-emerald-400" />
                  Audio
                </p>
                <SliderRow
                  label="Volume"
                  value={selectedClip.volume}
                  min={0}
                  max={200}
                  unit="%"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({ ...c, volume: val }))
                  }
                />
                <div className="grid grid-cols-2 gap-2">
                  <SliderRow
                    label="Fade In"
                    value={selectedClip.fadeInSec ?? 0}
                    min={0}
                    max={4}
                    step={0.1}
                    unit="s"
                    onChange={(val) =>
                      onUpdateClip(selectedClip.id, (c) => ({ ...c, fadeInSec: val }))
                    }
                  />
                  <SliderRow
                    label="Fade Out"
                    value={selectedClip.fadeOutSec ?? 0}
                    min={0}
                    max={4}
                    step={0.1}
                    unit="s"
                    onChange={(val) =>
                      onUpdateClip(selectedClip.id, (c) => ({ ...c, fadeOutSec: val }))
                    }
                  />
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        noiseReduction: !c.noiseReduction,
                      }))
                    }
                    className={cn(
                      "rounded border px-2 py-1 text-[10px] font-medium",
                      selectedClip.noiseReduction
                        ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                        : "border-slate-800 text-slate-400"
                    )}
                  >
                    Denoise {selectedClip.noiseReduction ? "ON" : "OFF"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        voiceClarity: !c.voiceClarity,
                      }))
                    }
                    className={cn(
                      "rounded border px-2 py-1 text-[10px] font-medium",
                      selectedClip.voiceClarity
                        ? "border-indigo-500/50 bg-indigo-500/15 text-indigo-300"
                        : "border-slate-800 text-slate-400"
                    )}
                  >
                    Voice Clarity {selectedClip.voiceClarity ? "ON" : "OFF"}
                  </button>
                </div>
              </div>

              {/* Color Settings */}
              <div className="space-y-2.5 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Palette className="h-3 w-3 text-[var(--brand-primary)]" />
                  Color Settings
                </p>
                <select
                  aria-label="Color LUT preset"
                  value={selectedClip.color.lutPreset}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, lutPreset: e.target.value },
                    }))
                  }
                  className="h-7 w-full rounded border border-slate-800 bg-[#141722] px-2 text-xs text-white"
                >
                  {LUT_OPTIONS.map((lut) => (
                    <option key={lut}>{lut}</option>
                  ))}
                </select>
                <SliderRow
                  label="Brightness"
                  value={selectedClip.color.brightness}
                  min={50}
                  max={150}
                  unit="%"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, brightness: val },
                    }))
                  }
                />
                <SliderRow
                  label="Contrast"
                  value={selectedClip.color.contrast}
                  min={50}
                  max={150}
                  unit="%"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, contrast: val },
                    }))
                  }
                />
                <SliderRow
                  label="Saturation"
                  value={selectedClip.color.saturation}
                  min={0}
                  max={200}
                  unit="%"
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, saturation: val },
                    }))
                  }
                />
                <SliderRow
                  label="Warmth"
                  value={selectedClip.color.warmth}
                  min={-50}
                  max={50}
                  onChange={(val) =>
                    onUpdateClip(selectedClip.id, (c) => ({
                      ...c,
                      color: { ...c.color, warmth: val },
                    }))
                  }
                />
              </div>

              {/* Effects */}
              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Effects ({selectedClip.effects.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {selectedClip.effects.map((fx) => (
                    <span
                      key={fx}
                      className="inline-flex items-center gap-1 rounded bg-[var(--brand-primary)]/20 px-2 py-0.5 text-[10px] text-indigo-200"
                    >
                      {fx}
                      <button
                        type="button"
                        aria-label={`Remove effect ${fx}`}
                        onClick={() =>
                          onUpdateClip(selectedClip.id, (c) => ({
                            ...c,
                            effects: c.effects.filter((item) => item !== fx),
                          }))
                        }
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                <div className="flex gap-1.5">
                  <input
                    value={customEffectInput}
                    onChange={(e) => setCustomEffectInput(e.target.value)}
                    placeholder="Add effect (e.g. Film Grain)"
                    className="h-7 flex-1 rounded border border-slate-800 bg-[#141722] px-2 text-xs text-white"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 border-slate-700 bg-white/5 px-2 text-[10px] text-slate-200"
                    onClick={() => {
                      addEffectToClip(customEffectInput);
                      setCustomEffectInput("");
                    }}
                  >
                    Add
                  </Button>
                </div>
              </div>

              {/* Transitions */}
              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Transitions
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-400">Transition In</label>
                    <select
                      aria-label="Transition In"
                      value={selectedClip.transitionIn.type}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transitionIn: {
                            ...c.transitionIn,
                            type: e.target.value as TransitionType,
                          },
                        }))
                      }
                      className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                    >
                      {TRANSITION_OPTIONS.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-400">Transition Out</label>
                    <select
                      aria-label="Transition Out"
                      value={selectedClip.transitionOut.type}
                      onChange={(e) =>
                        onUpdateClip(selectedClip.id, (c) => ({
                          ...c,
                          transitionOut: {
                            ...c.transitionOut,
                            type: e.target.value as TransitionType,
                          },
                        }))
                      }
                      className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                    >
                      {TRANSITION_OPTIONS.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {selectedClip.transitionIn.type !== "None" ? (
                  <SliderRow
                    label="Transition In Duration"
                    value={selectedClip.transitionIn.durationSec}
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    unit="s"
                    onChange={(val) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transitionIn: { ...c.transitionIn, durationSec: val },
                      }))
                    }
                  />
                ) : null}
                {selectedClip.transitionOut.type !== "None" ? (
                  <SliderRow
                    label="Transition Out Duration"
                    value={selectedClip.transitionOut.durationSec}
                    min={0.1}
                    max={2.0}
                    step={0.05}
                    unit="s"
                    onChange={(val) =>
                      onUpdateClip(selectedClip.id, (c) => ({
                        ...c,
                        transitionOut: { ...c.transitionOut, durationSec: val },
                      }))
                    }
                  />
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 p-6 text-center text-slate-400">
              Select any clip on the multi-track timeline to edit Transform, Volume, Color, Effects, and Transitions.
            </div>
          )
        ) : null}

        {/* STEP 09 AI ENGINE PANEL */}
        {activeTab === "ai_engine" ? (
          <AiEnginePanel
            projectId={projectId}
            isPersisted={isPersisted}
            primaryObjectKey={primaryObjectKey}
            playheadSec={playheadSec}
            settings={settings}
            clips={clips}
            requestedSubTab={requestedEngineTab}
            onWaveformExtracted={onWaveformExtracted}
            onScenesExtracted={onScenesExtracted}
            onAudioExtracted={onAudioExtracted}
            onTranscriptUpdated={onTranscriptUpdated}
            onApplySilenceRemoval={onApplySilenceRemoval}
            onApplyCaptionsToTimeline={onApplyCaptionsToTimeline}
            onApplyScenesToTimeline={onApplyScenesToTimeline}
            onSeekTo={onSeekTo}
            onCaptionStyleChange={onCaptionStyleChange}
            onRequestConfirm={onRequestConfirm}
          />
        ) : null}

        {/* TAB 2: AI ASSISTANT (Step 9D Local Qwen + Qwen3-VL Brain + Offline Preview Fallback) */}
        {activeTab === "assistant" ? (
          <div className="space-y-4">
            <AiBrainPanel
              projectId={projectId}
              isPersisted={isPersisted}
              primaryObjectKey={primaryObjectKey}
              prefillCommand={prefillBrainCommand}
              onSeekTo={onSeekTo}
              onApplyBrainTimeline={onApplyBrainTimeline}
              onFallbackLocalCommand={onProposeAssistantCommand}
            />

            {/* Proposed Changes Review Box (offline / quick fallback) */}
            {pendingProposal ? (
              <div
                className={cn(
                  "space-y-2.5 rounded-lg border p-3",
                  pendingProposal.destructive
                    ? "border-amber-500/50 bg-amber-500/10"
                    : "border-[var(--brand-primary)]/50 bg-[var(--brand-primary)]/10"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    {pendingProposal.destructive ? (
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5 text-indigo-300" />
                    )}
                    Proposed Changes
                  </span>
                  <Badge variant={pendingProposal.destructive ? "warning" : "default"}>
                    {pendingProposal.destructive ? "Destructive Review" : "Edit Preview"}
                  </Badge>
                </div>

                <p className="text-[11px] text-slate-200">{pendingProposal.summary}</p>
                <ul className="space-y-1 text-[11px] text-slate-300">
                  {pendingProposal.changes.map((chg) => (
                    <li key={chg}>• {chg}</li>
                  ))}
                </ul>

                <div className="flex gap-2 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="gradient"
                    className="flex-1 h-7 text-[11px]"
                    onClick={onApplyProposal}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply Changes
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 border-slate-700 bg-transparent text-[11px] text-slate-300"
                    onClick={onDiscardProposal}
                  >
                    Discard
                  </Button>
                </div>
              </div>
            ) : null}

            {assistantHistory.length > 0 ? (
              <div className="space-y-1">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  Applied Commands
                </p>
                {assistantHistory.slice(0, 4).map((entry, idx) => (
                  <p key={`${entry}-${idx}`} className="font-mono text-[10px] text-slate-400">
                    ✓ {entry}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* TAB 3: REVISION HISTORY */}
        {activeTab === "history" ? (
          <div className="space-y-3">
            <p className="text-[11px] text-slate-400">
              Saved snapshots in PostgreSQL. Restoring preserves a rollback entry.
            </p>
            {revisions.length > 0 ? (
              <div className="space-y-2">
                {revisions.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] font-semibold text-white">
                        v{rev.version} — {rev.label}
                      </p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {new Date(rev.created_at).toLocaleTimeString()}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={restoringRevisionId === rev.id}
                      onClick={() => onRestoreRevision(rev.id)}
                      className="h-7 border-slate-700 bg-white/5 px-2 text-[10px] text-slate-200"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {restoringRevisionId === rev.id ? "..." : "Restore"}
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
                Click Save in the top toolbar or wait for auto-save to create your first snapshot.
              </div>
            )}
          </div>
        ) : null}
      </div>
    </aside>
  );
}
