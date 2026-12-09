"use client";

import * as React from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  Crop,
  Film,
  KeyRound,
  Music,
  RotateCcw,
  Send,
  Sparkles,
  Undo2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  SUPPORTED_AI_BRAIN_COMMANDS,
  aiEditBrainService,
  type AiBrainCapabilities,
  type AiBrainJob,
} from "@/services/ai-edit-brain.service";
import { getMediaStreamUrl } from "@/services/timeline.service";
import {
  getStoredAiKeys,
  probeLocalOllama,
  saveStoredAiKeys,
  type LocalOllamaStatus,
} from "../ai-timeline-agent";
import type { TimelineDocument } from "../types";

interface AiBrainPanelProps {
  projectId: string;
  isPersisted: boolean;
  primaryObjectKey?: string;
  prefillCommand?: { text: string; nonce: number } | null;
  onSeekTo: (sec: number) => void;
  onApplyBrainTimeline: (nextTimeline: Partial<TimelineDocument>, label: string) => void;
  onFallbackLocalCommand: (command: string) => void;
}

export function AiBrainPanel({
  projectId,
  isPersisted,
  primaryObjectKey,
  prefillCommand,
  onSeekTo,
  onApplyBrainTimeline,
  onFallbackLocalCommand,
}: AiBrainPanelProps) {
  const { accessToken } = useAuth();
  const [commandInput, setCommandInput] = React.useState("");
  const [caps, setCaps] = React.useState<AiBrainCapabilities | null>(null);
  const [localOllama, setLocalOllama] = React.useState<LocalOllamaStatus | null>(null);
  const [showApiSetup, setShowApiSetup] = React.useState(false);
  const [geminiKeyInput, setGeminiKeyInput] = React.useState(() => getStoredAiKeys().geminiKey);
  const [groqKeyInput, setGroqKeyInput] = React.useState(() => getStoredAiKeys().groqKey);
  const [keysSavedTick, setKeysSavedTick] = React.useState(false);
  const [activeJobId, setActiveJobId] = React.useState<string | null>(null);
  const [activeJob, setActiveJob] = React.useState<AiBrainJob | null>(null);
  const [selectedOps, setSelectedOps] = React.useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = React.useState(false);
  const [applying, setApplying] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [infoMsg, setInfoMsg] = React.useState<string | null>(null);
  const [showJsonPreview, setShowJsonPreview] = React.useState(false);

  const isJobBusy =
    submitting || activeJob?.status === "queued" || activeJob?.status === "processing";

  const [seenPrefillNonce, setSeenPrefillNonce] = React.useState(0);
  if (prefillCommand && prefillCommand.nonce !== seenPrefillNonce) {
    setSeenPrefillNonce(prefillCommand.nonce);
    if (prefillCommand.text) {
      setCommandInput(prefillCommand.text);
    }
  }

  React.useEffect(() => {
    let active = true;
    if (!isPersisted || !accessToken || accessToken === "dev-mock-token") {
      probeLocalOllama()
        .then((status) => {
          if (active) setLocalOllama(status);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    aiEditBrainService
      .getCapabilities(accessToken)
      .then((res) => {
        if (active) setCaps(res);
      })
      .catch(() => {});

    if (isPersisted) {
      aiEditBrainService
        .listProjectJobs(projectId, accessToken)
        .then((rows) => {
          if (active && rows.length > 0) {
            setActiveJob(rows[0]);
            setActiveJobId(rows[0].id);
            const ops = rows[0].ai_result?.operations ?? [];
            setSelectedOps(new Set(ops.map((o) => o.id)));
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [accessToken, isPersisted, projectId]);

  const populatedOpsForJobRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!activeJobId || !isPersisted || !accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const poll = () => {
      aiEditBrainService
        .getJob(activeJobId, accessToken)
        .then((job) => {
          if (!active) return;
          setActiveJob(job);
          if (
            job.status === "completed" ||
            job.status === "failed" ||
            job.status === "applied" ||
            job.status === "rejected" ||
            job.status === "reverted"
          ) {
            if (timer) {
              clearInterval(timer);
              timer = null;
            }
            if (job.status === "completed" && populatedOpsForJobRef.current !== job.id) {
              populatedOpsForJobRef.current = job.id;
              const ops = job.ai_result?.operations ?? [];
              setSelectedOps(new Set(ops.map((o) => o.id)));
            }
            if (job.status === "failed") {
              setErrorMsg(job.error_message || "AI Editing Brain failed.");
            }
          }
        })
        .catch(() => {});
    };

    poll();
    timer = setInterval(poll, 1400);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [activeJobId, isPersisted, accessToken]);

  async function runBrainCommand(
    rawCmd: string,
    mode: "suggest" | "highlights" | "shorts" = "suggest",
    shortsOpts?: { duration: number; platform: "instagram_reels" | "youtube_shorts" }
  ) {
    const cmd = rawCmd.trim();
    if (!cmd || isJobBusy) return;
    setErrorMsg(null);
    setInfoMsg(null);

    if (!isPersisted || !accessToken || accessToken === "dev-mock-token") {
      onFallbackLocalCommand(cmd);
      return;
    }

    setSubmitting(true);
    try {
      let queued;
      if (mode === "highlights") {
        queued = await aiEditBrainService.highlights(
          { project_id: projectId, command: cmd, object_key: primaryObjectKey, max_vision_frames: 4 },
          accessToken
        );
      } else if (mode === "shorts") {
        queued = await aiEditBrainService.shorts(
          {
            project_id: projectId,
            command: cmd,
            object_key: primaryObjectKey,
            target_duration_sec: shortsOpts?.duration ?? 30,
            platform: shortsOpts?.platform ?? "youtube_shorts",
            aspect_ratio: "9:16",
            max_vision_frames: 4,
          },
          accessToken
        );
      } else {
        queued = await aiEditBrainService.suggest(
          { project_id: projectId, command: cmd, object_key: primaryObjectKey, max_vision_frames: 4 },
          accessToken
        );
      }
      setCaps(queued.capabilities);
      populatedOpsForJobRef.current = null;
      setActiveJobId(queued.job_id);
      setInfoMsg(`Queued on ${queued.capabilities.selected_text_model ?? "local Qwen model"}...`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to queue AI Editing Brain job.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(action: "accept" | "reject" | "undo") {
    if (!activeJob) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setApplying(true);
    try {
      const res = await aiEditBrainService.applyDecision(
        {
          job_id: activeJob.id,
          action,
          selected_operation_ids:
            action === "accept" ? Array.from(selectedOps) : undefined,
        },
        accessToken
      );
      setInfoMsg(res.message);
      setActiveJob((prev) =>
        prev
          ? {
              ...prev,
              status: res.status,
              applied_version: res.timeline_version,
            }
          : prev
      );
      if ((action === "accept" || action === "undo") && res.timeline_state) {
        onApplyBrainTimeline(
          res.timeline_state as Partial<TimelineDocument>,
          action === "undo" ? `Undo AI: ${activeJob.command}` : `AI Brain: ${activeJob.command}`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Failed to ${action} AI changes.`);
    } finally {
      setApplying(false);
    }
  }

  const aiResult = activeJob?.ai_result;
  const operations = aiResult?.operations ?? [];
  const highlights = aiResult?.highlights ?? [];
  const sections = aiResult?.sections ?? [];
  const hooks = aiResult?.hooks ?? [];
  const captions = aiResult?.captions ?? [];
  const musicPlacements = aiResult?.music_placements ?? [];
  const crop = aiResult?.suggested_crop;

  return (
    <div className="space-y-3 text-xs">
      {/* Hardware & Local Ollama Model Readiness */}
      <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 text-[10px] space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-semibold text-white">
            <Brain className="h-3.5 w-3.5 text-indigo-400" />
            GEN CUT AI Copilot
          </span>
          <div className="flex items-center gap-1.5">
            {!isPersisted || !accessToken || accessToken === "dev-mock-token" ? (
              <Badge
                variant={
                  geminiKeyInput.trim() || groqKeyInput.trim() || (localOllama?.connected && localOllama?.model)
                    ? "success"
                    : "default"
                }
              >
                {geminiKeyInput.trim()
                  ? "Gemini Free"
                  : groqKeyInput.trim()
                    ? "Groq Free"
                    : localOllama?.connected && localOllama?.model
                      ? `Ollama: ${localOllama.model}`
                      : "Smart Agent Ready"}
              </Badge>
            ) : (
              <Badge variant={caps?.ollama_connected && caps?.selected_text_model ? "success" : "warning"}>
                {caps?.ollama_connected && caps?.selected_text_model ? caps.selected_text_model : "Offline / Missing"}
              </Badge>
            )}
            <button
              type="button"
              onClick={() => setShowApiSetup((s) => !s)}
              title="Configure Free Gemini / Groq API Keys"
              className="inline-flex h-5 w-5 items-center justify-center rounded border border-slate-800 bg-[#141824] text-slate-300 hover:border-indigo-500 hover:text-white"
            >
              <KeyRound className="h-3 w-3" />
            </button>
          </div>
        </div>
        <p className="text-slate-400">
          {!isPersisted || !accessToken || accessToken === "dev-mock-token"
            ? geminiKeyInput.trim()
              ? "Google Gemini Free API active — understands English, Tamil & Tanglish editing requests."
              : groqKeyInput.trim()
                ? "Groq Llama 3.3 70B Free API active — ultra-fast natural language editing."
                : localOllama?.connected && localOllama?.model
                  ? `Local LLM (${localOllama.model}) + multi-action NLE engine active.`
                  : "Built-in NLE agent active. Click the key icon to add a FREE Gemini or Groq API key for full AI understanding."
            : caps?.detail ?? "Checking Ollama model & hardware availability..."}
        </p>
        {showApiSetup ? (
          <div className="mt-1.5 space-y-1.5 rounded border border-slate-800 bg-[#111522] p-2">
            <p className="font-semibold text-slate-200">Free Cloud AI Keys (Saved Locally)</p>
            <input
              type="password"
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
              placeholder="Gemini API Key (Free at aistudio.google.com)"
              className="w-full rounded border border-slate-700 bg-[#0B0D14] px-2 py-1 text-[10px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="password"
              value={groqKeyInput}
              onChange={(e) => setGroqKeyInput(e.target.value)}
              placeholder="Groq API Key (Free at console.groq.com)"
              className="w-full rounded border border-slate-700 bg-[#0B0D14] px-2 py-1 text-[10px] text-white placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                size="sm"
                variant="gradient"
                className="h-6 px-2.5 text-[10px]"
                onClick={() => {
                  saveStoredAiKeys({ geminiKey: geminiKeyInput, groqKey: groqKeyInput });
                  setKeysSavedTick(true);
                  setTimeout(() => setKeysSavedTick(false), 2000);
                }}
              >
                {keysSavedTick ? "Saved!" : "Save Free Keys"}
              </Button>
              <span className="text-[9px] text-slate-500">100% private in browser/app</span>
            </div>
          </div>
        ) : null}
        {caps?.selected_vision_model ? (
          <p className="font-mono text-[9px] text-emerald-300">
            Vision Frame Model: {caps.selected_vision_model}
          </p>
        ) : null}
      </div>

      {/* Command Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runBrainCommand(commandInput, "suggest");
        }}
        className="space-y-2"
      >
        <textarea
          rows={2}
          aria-label="AI Editing Brain command"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void runBrainCommand(commandInput, "suggest");
            }
          }}
          placeholder='Tell me how to edit, e.g. "split at 3s, 1.5x speed, 9:16 vertical, warm color"'
          className="w-full rounded-lg border border-slate-800 bg-[#0B0D14] p-2 text-xs text-white placeholder:text-slate-500 focus:border-[var(--brand-primary)] focus:outline-none"
        />
        <div className="grid grid-cols-3 gap-1.5">
          <Button
            type="submit"
            variant="gradient"
            size="sm"
            disabled={isJobBusy}
            className="col-span-1 h-7 text-[10px]"
          >
            <Send className="h-3 w-3" />
            Suggest
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isJobBusy}
            onClick={() =>
              void runBrainCommand(
                commandInput || "Find best highlights and important moments.",
                "highlights"
              )
            }
            className="h-7 border-slate-700 bg-white/5 text-[10px] text-slate-200"
          >
            <Sparkles className="h-3 w-3" />
            Highlights
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isJobBusy}
            onClick={() =>
              void runBrainCommand(
                commandInput || "Create a 30-second vertical YouTube short.",
                "shorts",
                { duration: 30, platform: "youtube_shorts" }
              )
            }
            className="h-7 border-slate-700 bg-white/5 text-[10px] text-slate-200"
          >
            <Film className="h-3 w-3" />
            30s Short
          </Button>
        </div>
      </form>

      {/* Supported Quick Commands */}
      <div className="space-y-1">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Supported Commands
        </p>
        <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto pr-1">
          {SUPPORTED_AI_BRAIN_COMMANDS.map((cmd) => (
            <button
              key={cmd}
              type="button"
              disabled={isJobBusy}
              onClick={() => {
                setCommandInput(cmd);
                const lower = cmd.toLowerCase();
                if (lower.includes("60-second")) {
                  void runBrainCommand(cmd, "shorts", { duration: 60, platform: "youtube_shorts" });
                } else if (lower.includes("30-second") || lower.includes("short")) {
                  void runBrainCommand(cmd, "shorts", { duration: 30, platform: "youtube_shorts" });
                } else if (lower.includes("reels")) {
                  void runBrainCommand(cmd, "shorts", { duration: 30, platform: "instagram_reels" });
                } else if (lower.includes("highlight") || lower.includes("moment")) {
                  void runBrainCommand(cmd, "highlights");
                } else {
                  void runBrainCommand(cmd, "suggest");
                }
              }}
              className="rounded border border-slate-800 bg-[#141722] px-1.5 py-0.5 text-left text-[10px] text-slate-200 hover:border-[var(--brand-primary)] hover:text-white disabled:opacity-50"
            >
              {cmd}
            </button>
          ))}
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-200">
          {errorMsg}
        </div>
      ) : null}
      {infoMsg ? (
        <div className="rounded border border-emerald-500/35 bg-emerald-500/10 p-2 text-[11px] text-emerald-200">
          {infoMsg}
        </div>
      ) : null}

      {/* Live Job Status */}
      {activeJob && (activeJob.status === "queued" || activeJob.status === "processing") ? (
        <div className="space-y-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/10 p-2.5">
          <div className="flex items-center justify-between font-mono text-[10px] text-indigo-200">
            <span>{activeJob.stage_message}</span>
            <span>{activeJob.progress}%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-[var(--brand-primary)] transition-all"
              style={{ width: `${activeJob.progress}%` }}
            />
          </div>
        </div>
      ) : null}

      {/* Sampled Vision Frames */}
      {activeJob?.sampled_frames && activeJob.sampled_frames.length > 0 ? (
        <div className="space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Sampled Vision Frames ({activeJob.vision_model_used ?? "Metadata"})
          </p>
          <div className="grid grid-cols-4 gap-1">
            {activeJob.sampled_frames.map((frame) => (
              <button
                key={frame.object_key}
                type="button"
                onClick={() => onSeekTo(frame.timestamp_sec)}
                className="group relative overflow-hidden rounded border border-slate-800 bg-black"
                title={`Seek to ${frame.timestamp_sec}s`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={getMediaStreamUrl(frame.object_key, accessToken)}
                  alt={`Frame ${frame.index}`}
                  className="aspect-video w-full object-cover"
                />
                <span className="absolute bottom-0 right-0 bg-black/75 px-1 font-mono text-[8px] text-slate-200">
                  {frame.timestamp_sec}s
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {/* Validated Suggestions & Timeline Preview */}
      {activeJob && aiResult && operations.length > 0 ? (
        <div className="space-y-2.5 rounded-lg border border-[var(--brand-primary)]/40 bg-[#0B0D14] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white">AI Plan Preview</span>
            <div className="flex items-center gap-1.5">
              {typeof aiResult.overall_confidence === "number" ? (
                <Badge variant="default">
                  {Math.round(aiResult.overall_confidence * 100)}% conf
                </Badge>
              ) : null}
              <Badge variant={activeJob.status === "applied" ? "success" : "outline"}>
                {activeJob.status}
              </Badge>
            </div>
          </div>

          <p className="text-[11px] text-slate-200">{aiResult.summary}</p>

          {crop ? (
            <div className="flex items-center justify-between rounded border border-slate-800 bg-[#141722] px-2 py-1 text-[10px] text-slate-300">
              <span className="inline-flex items-center gap-1">
                <Crop className="h-3 w-3 text-indigo-300" />
                Crop: <strong className="text-white">{crop.aspect_ratio}</strong> ({crop.scale_percent}%)
              </span>
              <span className="font-mono text-slate-400">X {crop.focus_x_percent}%</span>
            </div>
          ) : null}

          {/* Allowlisted Operations Selection */}
          <div className="max-h-44 space-y-1.5 overflow-y-auto pr-1">
            {operations.map((op) => (
              <label
                key={op.id}
                className="flex cursor-pointer items-start gap-2 rounded border border-slate-800 bg-[#141722] p-2 text-[10px]"
              >
                <input
                  type="checkbox"
                  checked={selectedOps.has(op.id)}
                  onChange={() =>
                    setSelectedOps((prev) => {
                      const next = new Set(prev);
                      if (next.has(op.id)) next.delete(op.id);
                      else next.add(op.id);
                      return next;
                    })
                  }
                  className="mt-0.5 accent-[var(--brand-primary)]"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-white">{op.title}</span>
                    <span className="font-mono text-[9px] text-indigo-300">
                      {Math.round(op.confidence * 100)}%
                    </span>
                  </div>
                  <p className="text-slate-400">{op.description}</p>
                  <div className="flex items-center gap-2 font-mono text-[9px] text-slate-300">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        onSeekTo(op.start_sec);
                      }}
                      className="text-indigo-300 hover:underline"
                    >
                      {op.start_sec}s – {op.end_sec}s
                    </button>
                    <span className="rounded bg-slate-800 px-1 text-slate-300">
                      {op.operation_type}
                    </span>
                  </div>
                </div>
              </label>
            ))}
          </div>

          {/* Hooks, Sections, Highlights, Music Summary */}
          {(hooks.length > 0 || highlights.length > 0 || sections.length > 0 || captions.length > 0 || musicPlacements.length > 0) ? (
            <div className="space-y-1 border-t border-slate-800 pt-1.5 text-[10px] text-slate-300">
              {hooks.length > 0 ? (
                <p>
                  <strong className="text-amber-300">Hooks:</strong>{" "}
                  {hooks.map((h) => `${h.label} (${h.start_sec}s–${h.end_sec}s)`).join(", ")}
                </p>
              ) : null}
              {sections.length > 0 ? (
                <p>
                  <strong className="text-sky-300">Sections:</strong>{" "}
                  {sections.map((s) => `${s.label} (${s.start_sec}s)`).join(" • ")}
                </p>
              ) : null}
              {musicPlacements.length > 0 ? (
                <p className="inline-flex items-center gap-1">
                  <Music className="h-3 w-3 text-emerald-300" />
                  BGM: {musicPlacements[0].mood} ({musicPlacements[0].volume_percent}%)
                </p>
              ) : null}
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => setShowJsonPreview((v) => !v)}
            className="text-[10px] font-mono text-indigo-300 hover:underline"
          >
            {showJsonPreview ? "Hide Validated Timeline JSON" : "Inspect Validated Timeline JSON"}
          </button>

          {showJsonPreview ? (
            <pre className="max-h-36 overflow-auto rounded border border-slate-800 bg-black p-2 font-mono text-[9px] text-emerald-300">
              {JSON.stringify(aiResult.timeline_json, null, 2)}
            </pre>
          ) : null}

          {/* Accept / Reject / Undo Controls */}
          <div className="flex flex-wrap gap-1.5 pt-1">
            {activeJob.status !== "applied" ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  disabled={applying || selectedOps.size === 0}
                  onClick={() => void handleDecision("accept")}
                  className="h-7 flex-1 text-[10px]"
                >
                  <Check className="h-3 w-3" />
                  Accept & Apply
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={applying || activeJob.status === "rejected"}
                  onClick={() => void handleDecision("reject")}
                  className="h-7 border-slate-700 bg-transparent text-[10px] text-slate-300"
                >
                  <X className="h-3 w-3" />
                  Reject
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={applying}
                onClick={() => void handleDecision("undo")}
                className="h-7 flex-1 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-200"
              >
                <Undo2 className="h-3 w-3" />
                Undo AI Apply (Restore Timeline)
              </Button>
            )}
            {activeJob.status === "reverted" ? (
              <span className="inline-flex items-center gap-1 text-[10px] text-amber-300">
                <RotateCcw className="h-3 w-3" />
                Reverted safely (original media untouched)
              </span>
            ) : null}
          </div>
        </div>
      ) : activeJob?.status === "failed" ? (
        <div className="flex items-start gap-1.5 rounded border border-amber-500/35 bg-amber-500/10 p-2 text-[10px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{activeJob.error_message || "AI Editing Brain could not complete."}</span>
        </div>
      ) : null}
    </div>
  );
}
