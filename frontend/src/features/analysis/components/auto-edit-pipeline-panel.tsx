"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Film,
  Loader2,
  RotateCcw,
  Scissors,
  Sparkles,
  Wand2,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROUTES } from "@/lib/constants/routes";
import { aiEditBrainService } from "@/services/ai-edit-brain.service";
import { analysisService } from "@/services/analysis.service";
import type { BackendProject } from "@/services/projects.service";
import {
  renderEngineService,
  type Step9eRenderClipPayload,
  type Step9eRenderJobStatus,
} from "@/services/render-engine.service";
import { speechCaptionsService } from "@/services/speech-captions.service";
import { videoAnalysisService } from "@/services/video-analysis.service";
import { cn } from "@/lib/utils";

type StageState = "pending" | "active" | "completed" | "skipped" | "failed";

interface PipelineStage {
  id: number;
  label: string;
  state: StageState;
  detail: string;
}

const INITIAL_STAGES: PipelineStage[] = [
  { id: 1, label: "Uploading footage", state: "pending", detail: "Verify RAW storage" },
  { id: 2, label: "Analysing video", state: "pending", detail: "PySceneDetect & OpenCV" },
  { id: 3, label: "Extracting audio and speech", state: "pending", detail: "Faster-Whisper STT" },
  { id: 4, label: "Understanding user instructions", state: "pending", detail: "Style & prompt plan" },
  { id: 5, label: "Selecting suitable clips", state: "pending", detail: "Qwen highlight scoring" },
  { id: 6, label: "Creating editing plan", state: "pending", detail: "Qwen + Vision structure" },
  { id: 7, label: "Generating timeline", state: "pending", detail: "Validated timeline JSON" },
  { id: 8, label: "Applying effects and transitions", state: "pending", detail: "Persist AI edits" },
  { id: 9, label: "Rendering final video", state: "pending", detail: "FFmpeg H.264 / AAC" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function resolveLanguageCode(project: BackendProject): "auto" | "en" | "ta" | "none" {
  const instr = (project.instructions ?? {}) as Record<string, unknown>;
  const explicit = String(instr.subtitle_language ?? "").toLowerCase();
  if (explicit === "en" || explicit === "ta" || explicit === "auto" || explicit === "none") {
    return explicit;
  }
  const pref = String(instr.subtitle_preference ?? "").toLowerCase();
  if (pref.includes("no subtitle")) return "none";
  if (pref.includes("tamil")) return "ta";
  if (pref.includes("english")) return "en";
  return "auto";
}

function buildRenderClipsFromTimeline(
  project: BackendProject,
  timelineState: Record<string, unknown> | null | undefined
): Step9eRenderClipPayload[] {
  const raws = Array.isArray(project.raw_assets) ? project.raw_assets : [];
  const primary = (raws[0] ?? {}) as Record<string, unknown>;
  const primaryKey = String(primary.object_key ?? "");
  const primaryDur = Math.max(0.5, Number(primary.duration_seconds ?? 8.0));

  const tracks = Array.isArray(timelineState?.tracks)
    ? (timelineState?.tracks as Array<Record<string, unknown>>)
    : [];
  const extracted: Step9eRenderClipPayload[] = [];

  for (const trk of tracks) {
    const trkId = String(trk.id ?? "trk-main");
    const trkKind = String(trk.kind ?? "video");
    const clips = Array.isArray(trk.clips) ? (trk.clips as Array<Record<string, unknown>>) : [];
    for (const c of clips) {
      const kindRaw = String(
        c.kind ?? (trkKind === "audio" ? "music" : trkKind === "captions" ? "captions" : "main")
      );
      const allowedKind = (
        ["main", "broll", "overlay", "text", "captions", "music", "voice", "sfx"].includes(kindRaw)
          ? kindRaw
          : "main"
      ) as Step9eRenderClipPayload["kind"];
      const objKey = typeof c.objectKey === "string" && c.objectKey ? c.objectKey : allowedKind === "main" ? primaryKey : undefined;
      if ((allowedKind === "main" || allowedKind === "broll") && !objKey) continue;
      extracted.push({
        id: String(c.id ?? `clip-${extracted.length + 1}`),
        trackId: trkId,
        kind: allowedKind,
        title: String(c.title ?? "AI Clip"),
        objectKey: objKey,
        subtitleText: typeof c.subtitleText === "string" ? c.subtitleText : undefined,
        startSec: Math.max(0, Number(c.startSec ?? 0)),
        durationSec: Math.max(0.25, Number(c.durationSec ?? primaryDur)),
        trimInSec: Math.max(0, Number(c.trimInSec ?? 0)),
        sourceDurationSec: Math.max(0.5, Number(c.sourceDurationSec ?? primaryDur)),
        positionX: Number(c.positionX ?? 0),
        positionY: Number(c.positionY ?? 0),
        scale: Number(c.scale ?? 100),
        rotation: Number(c.rotation ?? 0),
        speed: Number(c.speed ?? 1),
        volume: Number(c.volume ?? 100),
        fadeInSec: Number(c.fadeInSec ?? 0),
        fadeOutSec: Number(c.fadeOutSec ?? 0),
        noiseReduction: Boolean(c.noiseReduction ?? false),
        voiceClarity: Boolean(c.voiceClarity ?? false),
        color: {
          brightness: 100,
          contrast: 100,
          saturation: 100,
          warmth: 0,
          lutPreset: "Neutral Rec.709",
        },
        transitionIn: { type: "Cross Dissolve", durationSec: 0.35 },
        transitionOut: { type: "None", durationSec: 0.35 },
      });
    }
  }

  if (!extracted.some((c) => c.kind === "main" && c.objectKey) && primaryKey) {
    extracted.unshift({
      id: "ai-main-1",
      trackId: "trk-v1",
      kind: "main",
      title: String(primary.filename ?? "Master Clip"),
      objectKey: primaryKey,
      startSec: 0,
      durationSec: primaryDur,
      trimInSec: 0,
      sourceDurationSec: primaryDur,
      positionX: 0,
      positionY: 0,
      scale: 100,
      rotation: 0,
      speed: 1,
      volume: 100,
      fadeInSec: 0.2,
      fadeOutSec: 0.3,
      noiseReduction: false,
      voiceClarity: true,
      color: { brightness: 100, contrast: 100, saturation: 100, warmth: 0, lutPreset: "Neutral Rec.709" },
      transitionIn: { type: "None", durationSec: 0.35 },
      transitionOut: { type: "None", durationSec: 0.35 },
    });
  }

  return extracted;
}

interface AutoEditPipelinePanelProps {
  project: BackendProject;
  accessToken: string | null;
  autoStart?: boolean;
  onAnalysisCompleted?: () => void;
}

export function AutoEditPipelinePanel({
  project,
  accessToken,
  autoStart = false,
  onAnalysisCompleted,
}: AutoEditPipelinePanelProps) {
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");
  const autoTriggeredRef = React.useRef(false);

  const [stages, setStages] = React.useState<PipelineStage[]>(INITIAL_STAGES);
  const [running, setRunning] = React.useState(false);
  const [pipelineError, setPipelineError] = React.useState<string | null>(null);
  const [activeRenderJob, setActiveRenderJob] = React.useState<Step9eRenderJobStatus | null>(null);
  const [previewBlobUrl, setPreviewBlobUrl] = React.useState<string | null>(null);
  const [modifyPrompt, setModifyPrompt] = React.useState("");
  const [modifying, setModifying] = React.useState(false);

  const rawAssets = Array.isArray(project.raw_assets) ? project.raw_assets : [];
  const primaryObjectKey = String(
    ((rawAssets[0] ?? {}) as Record<string, unknown>).object_key ?? ""
  );

  function setStage(id: number, state: StageState, detail?: string) {
    setStages((prev) =>
      prev.map((s) => (s.id === id ? { ...s, state, detail: detail ?? s.detail } : s))
    );
  }

  // Hydrate latest render job + preview blob if already rendered
  React.useEffect(() => {
    if (!isRealSession || !accessToken) return;
    let active = true;
    renderEngineService
      .listHistory(project.id, accessToken)
      .then((rows) => {
        if (!active || rows.length === 0) return;
        const latest = rows[0];
        setActiveRenderJob(latest);
        if (latest.status === "completed") {
          setStages((prev) =>
            prev.map((s) => ({ ...s, state: "completed" }))
          );
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [project.id, isRealSession, accessToken]);

  React.useEffect(() => {
    if (!activeRenderJob || activeRenderJob.status !== "completed" || !activeRenderJob.output_key || !isRealSession) {
      return;
    }
    let revoked = false;
    let objUrl: string | null = null;
    renderEngineService
      .downloadArtifactBlob(activeRenderJob.id, "mp4", accessToken)
      .then((blob) => {
        if (revoked) return;
        objUrl = URL.createObjectURL(blob);
        setPreviewBlobUrl(objUrl);
      })
      .catch(() => {});

    return () => {
      revoked = true;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [activeRenderJob, isRealSession, accessToken]);

  const executePipeline = React.useCallback(
    async (overrideCommand?: string) => {
      if (!isRealSession || !accessToken || !primaryObjectKey) {
        setPipelineError("Sign in and ensure at least one uploaded RAW video exists.");
        return;
      }

      setPipelineError(null);
      setRunning(true);
      setStages(INITIAL_STAGES);

      try {
        // Stage 1: Footage check
        setStage(1, "completed", `${rawAssets.length} RAW file(s) stored`);

        // Stage 2: Step 9B Video Analysis
        setStage(2, "active", "Running PySceneDetect & OpenCV...");
        const v9b = await videoAnalysisService.analyzeFromObjectKey(
          {
            object_key: primaryObjectKey,
            project_id: project.id,
            thumbnail_count: 4,
            scene_threshold: 27.0,
          },
          accessToken
        );
        let analysisDone = false;
        let vaPollErrs = 0;
        for (let i = 0; i < 120; i++) {
          try {
            const st = await videoAnalysisService.getAnalysis(v9b.video_id, accessToken);
            vaPollErrs = 0;
            setStage(2, "active", `${st.stage_message} (${st.progress}%)`);
            if (st.status === "completed") {
              setStage(2, "completed", `${st.scenes.length} scene(s), ${st.thumbnails.length} frames`);
              analysisDone = true;
              break;
            }
            if (st.status === "failed") {
              throw new Error(st.error_message || "Video analysis failed.");
            }
          } catch (pollErr) {
            if (pollErr instanceof Error && pollErr.message.includes("failed")) throw pollErr;
            vaPollErrs += 1;
            if (vaPollErrs >= 5) throw pollErr;
          }
          await sleep(1000);
        }
        if (!analysisDone) throw new Error("Video analysis timed out.");

        // Stage 3: Step 9C Speech & Captions
        const lang = resolveLanguageCode(project);
        if (lang === "none") {
          setStage(3, "skipped", "Subtitles disabled by project settings");
        } else {
          setStage(3, "active", `Transcribing speech (${lang})...`);
          const sttStart = await speechCaptionsService.startTranscription(
            {
              object_key: primaryObjectKey,
              project_id: project.id,
              language: lang,
            },
            accessToken
          );
          let sttDone = false;
          let sttPollErrs = 0;
          for (let i = 0; i < 120; i++) {
            try {
              const stt = await speechCaptionsService.getTranscription(sttStart.job_id, accessToken);
              sttPollErrs = 0;
              setStage(3, "active", `${stt.stage_message} (${stt.progress}%)`);
              if (stt.status === "completed") {
                setStage(3, "completed", `${stt.segments.length} caption segments (${stt.detected_language ?? lang})`);
                sttDone = true;
                break;
              }
              if (stt.status === "failed") {
                if ((stt.error_message || "").toLowerCase().includes("no audio stream")) {
                  setStage(3, "skipped", "Silent video (no audio track)");
                  sttDone = true;
                  break;
                }
                throw new Error(stt.error_message || "Speech transcription failed.");
              }
            } catch (pollErr) {
              if (pollErr instanceof Error && pollErr.message.includes("failed")) throw pollErr;
              sttPollErrs += 1;
              if (sttPollErrs >= 5) throw pollErr;
            }
            await sleep(1000);
          }
          if (!sttDone) throw new Error("Speech transcription timed out.");
        }

        // Stage 4: Instructions + Project Analysis record
        const userPrompt =
          overrideCommand?.trim() ||
          String(((project.instructions ?? {}) as Record<string, unknown>).prompt ?? "").trim() ||
          `Create a professional ${project.editing_style} edit in ${project.aspect_ratio}.`;

        setStage(4, "active", "Aligning style & instructions...");
        await analysisService.runAnalysis(
          project.id,
          { prompt: userPrompt },
          accessToken
        );
        onAnalysisCompleted?.();
        setStage(4, "completed", `${project.editing_style} • ${project.aspect_ratio}`);

        // Stages 5-7: Step 9D Qwen AI Editing Brain
        setStage(5, "active", "Scoring clips & sampling frames...");
        setStage(6, "active", "Querying Qwen + Qwen3-VL...");
        setStage(7, "pending", "Awaiting structured timeline JSON");

        const isShort = project.aspect_ratio === "9:16" || project.editing_style.toLowerCase().includes("reels");
        const brainStart = isShort
          ? await aiEditBrainService.shorts(
              {
                project_id: project.id,
                command: userPrompt,
                object_key: primaryObjectKey,
                aspect_ratio: "9:16",
                platform: project.editing_style.toLowerCase().includes("reels")
                  ? "instagram_reels"
                  : "youtube_shorts",
                target_duration_sec: 30,
                max_vision_frames: 4,
              },
              accessToken
            )
          : await aiEditBrainService.suggest(
              {
                project_id: project.id,
                command: userPrompt,
                object_key: primaryObjectKey,
                max_vision_frames: 4,
              },
              accessToken
            );

        let brainJob = null;
        let brainPollErrs = 0;
        for (let i = 0; i < 200; i++) {
          try {
            const bj = await aiEditBrainService.getJob(brainStart.job_id, accessToken);
            brainPollErrs = 0;
            setStage(6, "active", `${bj.stage_message} (${bj.progress}%)`);
            if (bj.status === "completed") {
              brainJob = bj;
              break;
            }
            if (bj.status === "failed") {
              throw new Error(bj.error_message || "AI Editing Brain failed.");
            }
          } catch (pollErr) {
            if (pollErr instanceof Error && pollErr.message.includes("failed")) throw pollErr;
            brainPollErrs += 1;
            if (brainPollErrs >= 6) throw pollErr;
          }
          await sleep(1500);
        }
        if (!brainJob) throw new Error("AI Editing Brain timed out.");

        const opsCount = brainJob.ai_result?.operations?.length ?? 0;
        setStage(5, "completed", `${brainJob.sampled_frames.length} keyframes inspected`);
        setStage(6, "completed", `${opsCount} AI edit instructions generated`);
        setStage(7, "completed", "Timeline JSON validated");

        // Stage 8: Apply AI edits to persisted project timeline
        setStage(8, "active", "Applying cuts, transitions & captions...");
        const applied = await aiEditBrainService.applyDecision(
          { job_id: brainJob.id, action: "accept" },
          accessToken
        );
        setStage(8, "completed", `Applied timeline v${applied.timeline_version ?? 1}`);

        // Stage 9: Step 9E FFmpeg Final MP4 Render
        const renderAspect: "9:16" | "16:9" | "1:1" | "4:5" =
          project.aspect_ratio === "9:16" ||
          project.aspect_ratio === "1:1" ||
          project.aspect_ratio === "4:5"
            ? project.aspect_ratio
            : "16:9";
        const renderRes: "720p" | "1080p" | "4K" =
          project.export_resolution === "4K"
            ? "4K"
            : project.export_resolution === "720p"
              ? "720p"
              : "1080p";

        const renderClips = buildRenderClipsFromTimeline(project, applied.timeline_state);
        const startRender = await renderEngineService.start(
          {
            project_id: project.id,
            aspect_ratio: renderAspect,
            resolution: renderRes,
            fps: Math.min(60, Math.max(24, Number(project.fps || 30))),
            export_format: "mp4",
            subtitle_format: lang === "none" ? "none" : "both",
            burn_subtitles: lang !== "none",
            denoise: true,
            clips: renderClips,
          },
          accessToken
        );

        setStage(9, "active", "Queued FFmpeg master encode...");
        let renderPollErrs = 0;
        for (let i = 0; i < 200; i++) {
          try {
            const rst = await renderEngineService.getStatus(startRender.job_id, accessToken);
            renderPollErrs = 0;
            setActiveRenderJob(rst);
            setStage(9, "active", `${rst.stage_message} (${rst.progress}%)`);
            if (rst.status === "completed") {
              setStage(
                9,
                "completed",
                `${rst.output_width}x${rst.output_height} • ${rst.rendered_duration_seconds}s`
              );
              break;
            }
            if (rst.status === "failed" || rst.status === "cancelled") {
              throw new Error(rst.error_message || `Render ended with status: ${rst.status}`);
            }
          } catch (pollErr) {
            if (pollErr instanceof Error && pollErr.message.includes("Render ended")) throw pollErr;
            renderPollErrs += 1;
            if (renderPollErrs >= 5) throw pollErr;
          }
          await sleep(1000);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Automated pipeline failed.";
        setPipelineError(msg);
        setStages((prev) =>
          prev.map((s) => (s.state === "active" ? { ...s, state: "failed", detail: msg } : s))
        );
      } finally {
        setRunning(false);
      }
    },
    [isRealSession, accessToken, primaryObjectKey, rawAssets.length, project, onAnalysisCompleted]
  );

  React.useEffect(() => {
    if (autoStart && !autoTriggeredRef.current && isRealSession && primaryObjectKey) {
      autoTriggeredRef.current = true;
      void executePipeline();
    }
  }, [autoStart, isRealSession, primaryObjectKey, executePipeline]);

  async function handleModifyWithAi(e: React.FormEvent) {
    e.preventDefault();
    if (!modifyPrompt.trim() || running) return;
    setModifying(true);
    await executePipeline(modifyPrompt.trim());
    setModifying(false);
    setModifyPrompt("");
  }

  async function handleDownload(format: "mp4" | "srt" | "vtt") {
    if (!activeRenderJob || activeRenderJob.status !== "completed" || !isRealSession) return;
    const blob = await renderEngineService.downloadArtifactBlob(
      activeRenderJob.id,
      format,
      accessToken
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gencut_${project.title.replace(/[^a-z0-9]/gi, "_").slice(0, 24)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCancelRender() {
    if (!activeRenderJob || !isRealSession) return;
    await renderEngineService.cancel(activeRenderJob.id, accessToken);
  }

  async function handleRetryRender() {
    if (!activeRenderJob || !isRealSession) return;
    setPipelineError(null);
    const res = await renderEngineService.retry(activeRenderJob.id, accessToken);
    setStage(9, "active", "Retrying FFmpeg encode...");
    for (let i = 0; i < 180; i++) {
      const rst = await renderEngineService.getStatus(res.job_id, accessToken);
      setActiveRenderJob(rst);
      if (rst.status === "completed") {
        setStage(9, "completed", `${rst.output_width}x${rst.output_height}`);
        break;
      }
      if (rst.status === "failed" || rst.status === "cancelled") {
        setPipelineError(rst.error_message || "Retry failed.");
        break;
      }
      await sleep(1000);
    }
  }

  return (
    <Card className="border-[#2a2f45] bg-[var(--surface)]">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Badge variant="default">AI AUTOMATIC EDITING ENGINE</Badge>
            {activeRenderJob ? (
              <Badge
                variant={
                  activeRenderJob.status === "completed"
                    ? "success"
                    : activeRenderJob.status === "failed"
                      ? "danger"
                      : "outline"
                }
              >
                Render: {activeRenderJob.status} ({activeRenderJob.progress}%)
              </Badge>
            ) : null}
          </div>
          <CardTitle className="text-base sm:text-lg">
            Autonomous AI Director — 9-Stage Production Pipeline
          </CardTitle>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="gradient"
            size="sm"
            disabled={running || !primaryObjectKey || !isRealSession}
            onClick={() => void executePipeline()}
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}
            {running ? "Processing Auto-Edit..." : "Generate My Video"}
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.app.editor(project.id)}>
              <Scissors className="h-3.5 w-3.5" />
              Open Manual Editor
            </Link>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 pt-5">
        {pipelineError ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-300">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {pipelineError}
            </span>
            {activeRenderJob && (activeRenderJob.status === "failed" || activeRenderJob.status === "cancelled") ? (
              <Button type="button" variant="outline" size="sm" onClick={() => void handleRetryRender()}>
                <RotateCcw className="h-3.5 w-3.5" />
                Retry Render
              </Button>
            ) : null}
          </div>
        ) : null}

        {/* 9 Real Pipeline Stages */}
        <div className="grid gap-2.5 sm:grid-cols-3">
          {stages.map((s) => (
            <div
              key={s.id}
              className={cn(
                "flex items-start gap-2.5 rounded-lg border p-3 text-xs",
                s.state === "active"
                  ? "border-[#4b4dff] bg-[var(--brand-tint)]"
                  : s.state === "completed"
                    ? "border-emerald-500/35 bg-emerald-500/5"
                    : s.state === "failed"
                      ? "border-red-500/40 bg-red-500/10"
                      : "border-[var(--border)] bg-[var(--surface-subtle)]"
              )}
            >
              <div className="mt-0.5 shrink-0">
                {s.state === "active" ? (
                  <Loader2 className="h-4 w-4 animate-spin text-[#818cf8]" />
                ) : s.state === "completed" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : s.state === "failed" ? (
                  <XCircle className="h-4 w-4 text-red-400" />
                ) : (
                  <Clock className="h-4 w-4 text-[var(--muted-foreground)]" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-[var(--foreground)]">
                  {s.id}. {s.label}
                </p>
                <p className="truncate font-mono text-[10px] text-[var(--muted-foreground)]">
                  {s.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        {running && activeRenderJob && (activeRenderJob.status === "queued" || activeRenderJob.status === "processing") ? (
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleCancelRender()}>
              Cancel Active Render
            </Button>
          </div>
        ) : null}

        {/* Phase 8: Final Video Preview & Delivery */}
        {activeRenderJob?.status === "completed" && activeRenderJob.output_key ? (
          <div className="grid gap-5 rounded-xl border border-[#2c334d] bg-[#0b0c10] p-4 lg:grid-cols-[1.25fr_0.75fr]">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400">
                  <Film className="h-4 w-4" />
                  Final Rendered Video Preview
                </span>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {activeRenderJob.output_width}x{activeRenderJob.output_height} •{" "}
                  {activeRenderJob.rendered_duration_seconds}s •{" "}
                  {activeRenderJob.video_codec ?? "h264"}/{activeRenderJob.audio_codec ?? "aac"}
                </span>
              </div>

              {previewBlobUrl ? (
                <video
                  controls
                  src={previewBlobUrl}
                  className="aspect-video w-full rounded-lg border border-[var(--border)] bg-black"
                />
              ) : (
                <div className="flex aspect-video items-center justify-center rounded-lg border border-[var(--border)] bg-black text-xs text-[var(--muted-foreground)]">
                  Loading authenticated MP4 stream...
                </div>
              )}
            </div>

            <div className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                  Delivery &amp; Editing Handoff
                </p>

                <Button
                  type="button"
                  variant="gradient"
                  size="sm"
                  className="w-full"
                  disabled={activeRenderJob.status !== "completed" || !activeRenderJob.output_key}
                  onClick={() => void handleDownload("mp4")}
                >
                  <Download className="h-4 w-4" />
                  Download Final MP4 ({Math.round(activeRenderJob.output_bytes / 1024)} KB)
                </Button>

                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!activeRenderJob.srt_output_key}
                    onClick={() => void handleDownload("srt")}
                  >
                    Download SRT
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={!activeRenderJob.vtt_output_key}
                    onClick={() => void handleDownload("vtt")}
                  >
                    Download VTT
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <Button asChild variant="outline" size="sm">
                    <Link href={ROUTES.app.editor(project.id)}>
                      <Scissors className="h-3.5 w-3.5" />
                      Manual Editor
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={ROUTES.app.exports}>
                      <ExternalLink className="h-3.5 w-3.5" />
                      Export History
                    </Link>
                  </Button>
                </div>
              </div>

              <form onSubmit={(e) => void handleModifyWithAi(e)} className="space-y-2 border-t border-[var(--border)] pt-3">
                <label className="flex items-center gap-1.5 text-xs font-medium">
                  <Sparkles className="h-3.5 w-3.5 text-[#818cf8]" />
                  Request AI Modifications
                </label>
                <textarea
                  rows={2}
                  value={modifyPrompt}
                  onChange={(e) => setModifyPrompt(e.target.value)}
                  placeholder="e.g., Make the opening tighter, keep highlights under 30s, or switch style..."
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--input-bg)] px-2.5 py-2 text-xs text-[var(--foreground)]"
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  className="w-full"
                  disabled={running || modifying || !modifyPrompt.trim()}
                >
                  Apply AI Changes &amp; Re-Render
                </Button>
              </form>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
