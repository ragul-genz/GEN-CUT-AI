"use client";

import * as React from "react";
import {
  Activity,
  AudioWaveform,
  Captions,
  CheckCircle2,
  Download,
  Film,
  Mic,
  Play,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
  Video,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  aiEngineService,
  type AiProcessingJob,
  type CaptionStyleConfig,
  type SceneItem,
  type ShortCandidate,
  type SilenceDetectResult,
  type TranscriptSegment,
} from "@/services/ai-engine.service";
import {
  CAPTION_PRESETS,
  speechCaptionsService,
  type CaptionAnimationName,
  type CaptionPresetName,
  type Step9cCaptionStyle,
  type Step9cSegment,
  type Step9cSilenceDetectResponse,
  type Step9cSilencePreviewResponse,
  type Step9cTranscriptionJob,
} from "@/services/speech-captions.service";
import { getMediaStreamUrl } from "@/services/timeline.service";
import {
  videoAnalysisService,
  type Step9bStoryboard,
  type Step9bVideoThumbnail,
} from "@/services/video-analysis.service";
import { cn } from "@/lib/utils";
import type { SequenceSettings, TimelineClip } from "../types";

export type AiSubModule =
  | "analysis"
  | "silence"
  | "transcript"
  | "captions"
  | "scenes"
  | "shorts"
  | "queue";

interface AiEnginePanelProps {
  projectId: string;
  isPersisted: boolean;
  primaryObjectKey?: string;
  playheadSec: number;
  settings: SequenceSettings;
  clips: TimelineClip[];
  requestedSubTab?: { tab: AiSubModule; nonce: number } | null;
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
  onCaptionStyleChange?: (style: Partial<Step9cCaptionStyle>) => void;
  onRequestConfirm?: (opts: {
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  }) => void;
}

const SHADOW_PRESETS: Array<{ label: string; value: string }> = [
  { label: "Soft Dark", value: "0 2px 8px rgba(0, 0, 0, 0.7)" },
  { label: "Heavy Contrast", value: "0 4px 12px rgba(0, 0, 0, 0.95)" },
  { label: "Neon Indigo", value: "0 0 12px rgba(75, 77, 255, 0.85)" },
  { label: "None", value: "none" },
];

const BACKGROUND_PRESETS: Array<{ label: string; value: string }> = [
  { label: "Studio Dark (82%)", value: "rgba(9, 10, 15, 0.82)" },
  { label: "Transparent", value: "transparent" },
  { label: "Solid Black", value: "rgba(0, 0, 0, 0.95)" },
  { label: "Brand Indigo", value: "rgba(75, 77, 255, 0.85)" },
];

function normalizeToStep9cStyle(
  incoming?: Partial<Step9cCaptionStyle> | Partial<CaptionStyleConfig>
): Step9cCaptionStyle {
  const base = CAPTION_PRESETS.Modern;
  if (!incoming) return base;
  const s = incoming as Partial<Step9cCaptionStyle> & Partial<CaptionStyleConfig>;
  return {
    preset: (s.preset as CaptionPresetName) ?? base.preset,
    mode: (s.mode as Step9cCaptionStyle["mode"]) ?? base.mode,
    font_family: s.font_family ?? s.font ?? base.font_family,
    font_size: s.font_size ?? s.size ?? base.font_size,
    text_color: s.text_color ?? s.color ?? base.text_color,
    background_color: s.background_color ?? base.background_color,
    position: s.position ?? base.position,
    stroke_color: s.stroke_color ?? base.stroke_color,
    stroke_width: s.stroke_width ?? base.stroke_width,
    shadow: s.shadow ?? base.shadow,
    animation: (s.animation as CaptionAnimationName) ?? base.animation,
  };
}

function toLegacyCaptionStyle(style: Step9cCaptionStyle): CaptionStyleConfig {
  return {
    mode: style.mode === "word" || style.mode === "word-by-word" ? "word" : "sentence",
    font: style.font_family,
    size: style.font_size,
    color: style.text_color,
    position: style.position,
    animation: style.animation === "karaoke-sweep" ? "fade" : style.animation,
  };
}

function formatSubtitleTime(sec: number, separator: "," | "."): string {
  const safe = Math.max(0, sec);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return `${pad2(h)}:${pad2(m)}:${pad2(s)}${separator}${String(ms).padStart(3, "0")}`;
}

function parseClientSubtitles(raw: string): Step9cSegment[] {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/^WEBVTT[^\n]*\n?/i, "").trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n{2,}/);
  const out: Step9cSegment[] = [];
  const toSec = (stamp: string) => {
    const parts = stamp.trim().replace(",", ".").split(":");
    if (parts.length === 3) {
      return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
    }
    if (parts.length === 2) {
      return Number(parts[0]) * 60 + Number(parts[1]);
    }
    return 0;
  };
  blocks.forEach((blk, idx) => {
    const lines = blk.split("\n").map((l) => l.trim()).filter(Boolean);
    const tsIdx = lines.findIndex((l) => l.includes("-->"));
    if (tsIdx === -1) return;
    const [a, b] = lines[tsIdx].split("-->").map((s) => s.trim().split(" ")[0]);
    const text = lines.slice(tsIdx + 1).join(" ").trim();
    if (!text) return;
    const start = Number(toSec(a).toFixed(2));
    const end = Math.max(start + 0.3, Number(toSec(b).toFixed(2)));
    out.push({ id: `imp-${idx + 1}`, start, end, text, speaker: "Speaker 1" });
  });
  return out;
}

export function AiEnginePanel({
  projectId,
  isPersisted,
  primaryObjectKey,
  playheadSec,
  settings,
  clips,
  requestedSubTab,
  onWaveformExtracted,
  onScenesExtracted,
  onAudioExtracted,
  onTranscriptUpdated,
  onApplySilenceRemoval,
  onApplyCaptionsToTimeline,
  onApplyScenesToTimeline,
  onSeekTo,
  onCaptionStyleChange,
  onRequestConfirm,
}: AiEnginePanelProps) {
  const { accessToken } = useAuth();
  const [subTab, setSubTab] = React.useState<AiSubModule>("analysis");

  const [seenTabNonce, setSeenTabNonce] = React.useState(0);
  if (requestedSubTab && requestedSubTab.nonce !== seenTabNonce) {
    setSeenTabNonce(requestedSubTab.nonce);
    setSubTab(requestedSubTab.tab);
  }

  // Shared Job Queue (Module 8)
  const [jobs, setJobs] = React.useState<AiProcessingJob[]>([]);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [actionInfo, setActionInfo] = React.useState<string | null>(null);

  // Module 1 & 5 State
  const [analysisResult, setAnalysisResult] = React.useState<Record<string, unknown> | null>(null);
  const [waveform, setWaveform] = React.useState<number[]>([]);
  const [scenes, setScenes] = React.useState<SceneItem[]>([]);
  const [thumbnails, setThumbnails] = React.useState<Step9bVideoThumbnail[]>([]);
  const [storyboard, setStoryboard] = React.useState<Step9bStoryboard | null>(null);
  const [audioKey, setAudioKey] = React.useState<string | null>(null);

  // Module 2 State (Step 9C Silero VAD + FFmpeg Silence Review & Preview)
  const [vadThreshold, setVadThreshold] = React.useState(0.45);
  const [minSilenceMs, setMinSilenceMs] = React.useState(500);
  const [silenceResult, setSilenceResult] = React.useState<SilenceDetectResult | null>(null);
  const [sileroResult, setSileroResult] = React.useState<Step9cSilenceDetectResponse | null>(null);
  const [excludedSilenceIdx, setExcludedSilenceIdx] = React.useState<Set<number>>(new Set());
  const [detectingSilence, setDetectingSilence] = React.useState(false);
  const [silencePreview, setSilencePreview] = React.useState<Step9cSilencePreviewResponse | null>(
    null
  );
  const [previewingSilence, setPreviewingSilence] = React.useState(false);

  // Module 3 & 4 State (Step 9C Faster-Whisper STT & Auto Captions)
  const [language, setLanguage] = React.useState<"auto" | "en" | "ta">("auto");
  const [step9cJobId, setStep9cJobId] = React.useState<string | null>(null);
  const [step9cJob, setStep9cJob] = React.useState<Step9cTranscriptionJob | null>(null);
  const [sttDetail, setSttDetail] = React.useState(
    "Faster-Whisper (CPU int8) + Silero VAD ready for auto/en/ta"
  );
  const [segments, setSegments] = React.useState<Step9cSegment[]>([]);
  const [captionStyle, setCaptionStyle] = React.useState<Step9cCaptionStyle>(
    CAPTION_PRESETS.Modern
  );
  const [savingTranscript, setSavingTranscript] = React.useState(false);
  const [showImportBox, setShowImportBox] = React.useState(false);
  const [importContent, setImportContent] = React.useState("");

  // Module 6 State
  const [shortsRatio, setShortsRatio] = React.useState<"9:16" | "16:9" | "1:1" | "4:5">("9:16");
  const [shortCandidates, setShortCandidates] = React.useState<ShortCandidate[]>([]);
  const [loadingShorts, setLoadingShorts] = React.useState(false);

  const refreshJobsAndTranscript = React.useCallback(async () => {
    if (!isPersisted || !accessToken || accessToken === "dev-mock-token") return;
    try {
      const [jobRows, tr] = await Promise.all([
        aiEngineService.listJobs(projectId, accessToken),
        aiEngineService.getTranscript(projectId, accessToken).catch(() => null),
      ]);
      setJobs(jobRows);

      const latestAnalysis = jobRows.find(
        (j) =>
          (j.job_type === "video_analysis" || j.job_type === "video_analysis_step9b") &&
          j.status === "completed"
      );
      if (latestAnalysis?.result_payload) {
        setAnalysisResult(latestAnalysis.result_payload);
        const wf = latestAnalysis.result_payload.waveform;
        if (Array.isArray(wf)) {
          setWaveform(wf as number[]);
          onWaveformExtracted(wf as number[]);
        }
        const sc = latestAnalysis.result_payload.scenes;
        if (Array.isArray(sc)) {
          setScenes(sc as SceneItem[]);
          onScenesExtracted?.(sc as SceneItem[]);
        }
        const thumbs = latestAnalysis.result_payload.thumbnails;
        if (Array.isArray(thumbs)) setThumbnails(thumbs as Step9bVideoThumbnail[]);
        const sb = latestAnalysis.result_payload.storyboard as Step9bStoryboard | undefined;
        if (sb?.object_key) setStoryboard(sb);
        const sil = latestAnalysis.result_payload.silence as SilenceDetectResult | undefined;
        if (sil) setSilenceResult(sil);
        const ak = latestAnalysis.result_payload.audio_object_key;
        if (typeof ak === "string") {
          setAudioKey(ak);
          onAudioExtracted?.(ak);
        }
      }

      if (tr) {
        setSttDetail(tr.stt_provider_detail);
        if (tr.segments.length > 0) {
          setSegments(tr.segments);
          onTranscriptUpdated?.(tr.segments);
        }
        const normalizedStyle = normalizeToStep9cStyle(tr.caption_style);
        setCaptionStyle(normalizedStyle);
        onCaptionStyleChange?.(normalizedStyle);
      }
    } catch {
      // Non-blocking poll
    }
  }, [
    isPersisted,
    accessToken,
    projectId,
    onWaveformExtracted,
    onScenesExtracted,
    onAudioExtracted,
    onTranscriptUpdated,
    onCaptionStyleChange,
  ]);

  React.useEffect(() => {
    if (!isPersisted || !accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    Promise.all([
      aiEngineService.listJobs(projectId, accessToken),
      aiEngineService.getTranscript(projectId, accessToken).catch(() => null),
    ])
      .then(([jobRows, tr]) => {
        if (!active) return;
        setJobs(jobRows);
        const latestAnalysis = jobRows.find(
          (j) =>
            (j.job_type === "video_analysis" || j.job_type === "video_analysis_step9b") &&
            j.status === "completed"
        );
        if (latestAnalysis?.result_payload) {
          setAnalysisResult(latestAnalysis.result_payload);
          const wf = latestAnalysis.result_payload.waveform;
          if (Array.isArray(wf)) {
            setWaveform(wf as number[]);
            onWaveformExtracted(wf as number[]);
          }
          const sc = latestAnalysis.result_payload.scenes;
          if (Array.isArray(sc)) {
            setScenes(sc as SceneItem[]);
            onScenesExtracted?.(sc as SceneItem[]);
          }
          const thumbs = latestAnalysis.result_payload.thumbnails;
          if (Array.isArray(thumbs)) setThumbnails(thumbs as Step9bVideoThumbnail[]);
          const sb = latestAnalysis.result_payload.storyboard as Step9bStoryboard | undefined;
          if (sb?.object_key) setStoryboard(sb);
          const sil = latestAnalysis.result_payload.silence as SilenceDetectResult | undefined;
          if (sil) setSilenceResult(sil);
          const ak = latestAnalysis.result_payload.audio_object_key;
          if (typeof ak === "string") {
            setAudioKey(ak);
            onAudioExtracted?.(ak);
          }
        }
        if (tr) {
          setSttDetail(tr.stt_provider_detail);
          if (tr.segments.length > 0) {
            setSegments(tr.segments);
            onTranscriptUpdated?.(tr.segments);
          }
          const normalizedStyle = normalizeToStep9cStyle(tr.caption_style);
          setCaptionStyle(normalizedStyle);
          onCaptionStyleChange?.(normalizedStyle);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [
    isPersisted,
    accessToken,
    projectId,
    onWaveformExtracted,
    onScenesExtracted,
    onAudioExtracted,
    onTranscriptUpdated,
    onCaptionStyleChange,
  ]);

  // Auto-poll active queued/processing jobs every 1.2s
  const hasActiveJobs = jobs.some((j) => j.status === "queued" || j.status === "processing");
  const analysisRunning = jobs.some(
    (j) =>
      (j.job_type === "video_analysis" || j.job_type === "video_analysis_step9b") &&
      (j.status === "queued" || j.status === "processing")
  );
  const sttRunning = step9cJob?.status === "queued" || step9cJob?.status === "processing";
  const renderRunning = jobs.some(
    (j) =>
      (j.job_type === "video_render" || j.job_type === "render_step9e") &&
      (j.status === "queued" || j.status === "processing")
  );
  React.useEffect(() => {
    if (!hasActiveJobs) return;
    const t = setInterval(() => {
      void refreshJobsAndTranscript();
    }, 1200);
    return () => clearInterval(t);
  }, [hasActiveJobs, refreshJobsAndTranscript]);

  async function handleRunAnalysis() {
    if (analysisRunning) return;
    setActionError(null);
    setActionInfo(null);
    if (!isPersisted) {
      setActionError("Save project to PostgreSQL first before running backend FFmpeg jobs.");
      return;
    }
    if (!primaryObjectKey) {
      setActionError("Import or select a real uploaded video clip with stored media first.");
      return;
    }
    try {
      const queued = await videoAnalysisService.analyzeFromObjectKey(
        {
          object_key: primaryObjectKey,
          project_id: projectId,
          thumbnail_count: 6,
          scene_threshold: 27.0,
        },
        accessToken
      );
      if (queued.job_id) {
        const job = await aiEngineService.getJob(queued.job_id, accessToken);
        setJobs((prev) => [job, ...prev]);
      }
      setActionInfo("PySceneDetect, OpenCV storyboard & FFmpeg waveform queued on Celery worker.");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to enqueue analysis.");
    }
  }

  const appliedStep9cJobRef = React.useRef<string | null>(null);
  const onCaptionStyleChangeRef = React.useRef(onCaptionStyleChange);
  const onApplyCaptionsToTimelineRef = React.useRef(onApplyCaptionsToTimeline);
  React.useEffect(() => {
    onCaptionStyleChangeRef.current = onCaptionStyleChange;
    onApplyCaptionsToTimelineRef.current = onApplyCaptionsToTimeline;
  }, [onCaptionStyleChange, onApplyCaptionsToTimeline]);

  // Poll active Step 9C Faster-Whisper job until terminal state
  React.useEffect(() => {
    if (!step9cJobId || !isPersisted || !accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;

    const fetchJob = () => {
      speechCaptionsService
        .getTranscription(step9cJobId, accessToken)
        .then((job) => {
          if (!active) return;
          setStep9cJob(job);
          if (job.status === "completed") {
            if (timer) {
              clearInterval(timer);
              timer = null;
            }
            if (appliedStep9cJobRef.current !== job.id) {
              appliedStep9cJobRef.current = job.id;
              setSegments(job.segments);
              const normalized = normalizeToStep9cStyle(job.caption_style);
              setCaptionStyle(normalized);
              onCaptionStyleChangeRef.current?.(normalized);
              onApplyCaptionsToTimelineRef.current(job.segments, normalized, true);
              setActionInfo(
                `Faster-Whisper finished (${job.detected_language ?? "auto"}, ${job.segments.length} segment(s)).`
              );
            }
          } else if (job.status === "failed") {
            if (timer) {
              clearInterval(timer);
              timer = null;
            }
            setActionError(job.error_message || "Transcription job failed.");
          }
        })
        .catch(() => {});
    };

    fetchJob();
    timer = setInterval(fetchJob, 1200);
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
  }, [step9cJobId, isPersisted, accessToken]);

  const computedKeepSegments = React.useMemo(() => {
    if (sileroResult) {
      const totalDur = Math.max(0.1, sileroResult.duration_seconds);
      const removed = sileroResult.silence_intervals
        .filter((_, idx) => !excludedSilenceIdx.has(idx))
        .sort((a, b) => a.start - b.start);
      if (removed.length === 0) {
        return [{ start: 0, end: Number(totalDur.toFixed(2)), duration: Number(totalDur.toFixed(2)) }];
      }
      const keeps: Array<{ start: number; end: number; duration: number }> = [];
      let cursor = 0;
      for (const s of removed) {
        if (s.start > cursor + 0.05) {
          keeps.push({
            start: Number(cursor.toFixed(2)),
            end: Number(s.start.toFixed(2)),
            duration: Number((s.start - cursor).toFixed(2)),
          });
        }
        cursor = Math.max(cursor, s.end);
      }
      if (cursor < totalDur - 0.05) {
        keeps.push({
          start: Number(cursor.toFixed(2)),
          end: Number(totalDur.toFixed(2)),
          duration: Number((totalDur - cursor).toFixed(2)),
        });
      }
      return keeps;
    }
    return silenceResult?.keep_segments ?? [];
  }, [sileroResult, excludedSilenceIdx, silenceResult]);

  async function handleDetectSilence() {
    setActionError(null);
    setActionInfo(null);
    setSilencePreview(null);
    if (!primaryObjectKey || !isPersisted) {
      setActionError("Uploaded source media in a saved project is required.");
      return;
    }
    setDetectingSilence(true);
    try {
      const res = await speechCaptionsService.detectSilenceVad(
        {
          object_key: primaryObjectKey,
          project_id: projectId,
          vad_threshold: vadThreshold,
          min_silence_ms: minSilenceMs,
        },
        accessToken
      );
      setSileroResult(res);
      setExcludedSilenceIdx(new Set());
      const totalSilence = res.silence_intervals.reduce((acc, s) => acc + s.duration, 0);
      setActionInfo(
        `Silero VAD found ${res.speech_intervals.length} speech, ${res.pause_intervals.length} pause, and ${res.silence_intervals.length} silence interval(s) (${totalSilence.toFixed(2)}s).`
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Silence detection failed.");
    } finally {
      setDetectingSilence(false);
    }
  }

  async function handlePreviewSilenceRemoval() {
    setActionError(null);
    if (!primaryObjectKey || !isPersisted || computedKeepSegments.length === 0) {
      setActionError("Detect speech/silence with at least one speech keep-segment first.");
      return;
    }
    setPreviewingSilence(true);
    try {
      const preview = await speechCaptionsService.previewSilenceRemoval(
        {
          object_key: primaryObjectKey,
          project_id: projectId,
          keep_segments: computedKeepSegments.map((s) => ({ start: s.start, end: s.end })),
        },
        accessToken
      );
      setSilencePreview(preview);
      setActionInfo(
        `Preview built: ${preview.original_duration_seconds}s -> ${preview.trimmed_duration_seconds}s (saved ${preview.saved_seconds}s).`
      );
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to build silence removal preview.");
    } finally {
      setPreviewingSilence(false);
    }
  }

  async function handleRunStt() {
    if (sttRunning) return;
    setActionError(null);
    setActionInfo(null);
    if (!primaryObjectKey || !isPersisted) {
      setActionError("Uploaded source media in a saved project is required.");
      return;
    }
    try {
      const started = await speechCaptionsService.startTranscription(
        { object_key: primaryObjectKey, project_id: projectId, language },
        accessToken
      );
      setStep9cJobId(started.job_id);
      setActionInfo(`Faster-Whisper STT queued (${language.toUpperCase()}) on Celery worker.`);
      void refreshJobsAndTranscript();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to start transcription.");
    }
  }

  function applyCaptionStyleUpdate(nextStyle: Step9cCaptionStyle) {
    setCaptionStyle(nextStyle);
    onCaptionStyleChange?.(nextStyle);
    if (segments.length > 0) {
      onApplyCaptionsToTimeline(segments, nextStyle, false);
    }
  }

  function handleSegmentTextEdit(idx: number, nextText: string) {
    const updated = segments.map((item, i) => (i === idx ? { ...item, text: nextText } : item));
    setSegments(updated);
    onTranscriptUpdated?.(updated);
    onApplyCaptionsToTimeline(updated, captionStyle, false);
  }

  async function handleSaveTranscript() {
    setActionError(null);
    setActionInfo(null);
    if (!isPersisted) return;
    setSavingTranscript(true);
    try {
      if (step9cJobId) {
        await speechCaptionsService.updateSegments(
          step9cJobId,
          { segments, caption_style: captionStyle },
          accessToken
        );
      }
      await aiEngineService.saveTranscript(
        projectId,
        {
          language: language === "ta" ? "ta" : "en",
          segments: segments.map((s) => ({
            id: s.id,
            start: s.start,
            end: s.end,
            text: s.text,
          })),
          caption_style: toLegacyCaptionStyle(captionStyle),
        },
        accessToken
      );
      onCaptionStyleChange?.(captionStyle);
      onApplyCaptionsToTimeline(segments, captionStyle, true);
      setActionInfo("Transcript & caption style persisted to PostgreSQL.");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to save transcript.");
    } finally {
      setSavingTranscript(false);
    }
  }

  async function handleImportSubtitles(rawText: string) {
    setActionError(null);
    setActionInfo(null);
    const trimmed = rawText.trim();
    if (!trimmed) {
      setActionError("Paste or upload SRT/VTT subtitle text first.");
      return;
    }
    try {
      let nextSegs: Step9cSegment[] = [];
      if (step9cJobId) {
        const res = await speechCaptionsService.importSubtitles(step9cJobId, trimmed, accessToken);
        nextSegs = res.segments;
      } else {
        nextSegs = parseClientSubtitles(trimmed);
      }
      if (nextSegs.length === 0) {
        setActionError("No valid SRT or WebVTT cues found in imported content.");
        return;
      }
      setSegments(nextSegs);
      onApplyCaptionsToTimeline(nextSegs, captionStyle, true);
      setShowImportBox(false);
      setImportContent("");
      setActionInfo(`Imported ${nextSegs.length} subtitle cue(s).`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Subtitle import failed.");
    }
  }

  async function handleExportSubtitles(format: "srt" | "vtt") {
    setActionError(null);
    try {
      let content: string;
      if (step9cJobId) {
        content = await speechCaptionsService.exportSubtitles(
          step9cJobId,
          format,
          captionStyle.mode,
          accessToken
        );
      } else if (format === "srt") {
        content = await aiEngineService.downloadSrt(
          projectId,
          captionStyle.mode === "word-by-word" ? "word" : "sentence",
          accessToken
        );
      } else {
        const lines = ["WEBVTT", ""];
        segments.forEach((seg, idx) => {
          lines.push(String(idx + 1));
          lines.push(`${formatSubtitleTime(seg.start, ".")} --> ${formatSubtitleTime(seg.end, ".")}`);
          lines.push(seg.speaker ? `<v ${seg.speaker}>${seg.text}` : seg.text);
          lines.push("");
        });
        content = lines.join("\n");
      }
      const mime = format === "vtt" ? "text/vtt;charset=utf-8" : "application/x-subrip;charset=utf-8";
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gencut_${projectId.slice(0, 8)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      setActionInfo(`Downloaded synchronized .${format.toUpperCase()} file.`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : `${format.toUpperCase()} export failed.`);
    }
  }

  async function handleSuggestShorts() {
    setActionError(null);
    if (!primaryObjectKey || !isPersisted) {
      setActionError("Uploaded source media in a saved project is required.");
      return;
    }
    setLoadingShorts(true);
    try {
      const res = await aiEngineService.suggestShorts(
        projectId,
        { object_key: primaryObjectKey, aspect_ratio: shortsRatio, max_clips: 4 },
        accessToken
      );
      setShortCandidates(res.candidates);
      setActionInfo(`Generated ${res.candidates.length} short clip candidate(s).`);
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Shorts generation failed.");
    } finally {
      setLoadingShorts(false);
    }
  }

  async function handleRenderMp4(customShort?: ShortCandidate) {
    if (renderRunning) return;
    setActionError(null);
    setActionInfo(null);
    if (!isPersisted) {
      setActionError("Save project to PostgreSQL first.");
      return;
    }

    const renderSegs = customShort
      ? [
          {
            object_key: primaryObjectKey ?? "",
            trim_in_sec: customShort.start_sec,
            duration_sec: Math.max(0.5, customShort.end_sec - customShort.start_sec),
            volume: 100,
            transition_in: "Cross Dissolve",
            noise_reduction: false,
          },
        ]
      : clips
          .filter((c) => (c.kind === "main" || c.kind === "broll") && c.objectKey)
          .map((c) => ({
            object_key: c.objectKey!,
            trim_in_sec: c.trimInSec,
            duration_sec: c.durationSec,
            volume: c.volume,
            transition_in: c.transitionIn.type,
            noise_reduction: c.noiseReduction,
          }));

    if (renderSegs.length === 0 || !renderSegs[0].object_key) {
      setActionError("At least one timeline clip with uploaded video media is required to render MP4.");
      return;
    }

    try {
      const job = await aiEngineService.startRender(
        projectId,
        {
          segments: renderSegs,
          aspect_ratio: customShort ? customShort.aspect_ratio : settings.aspectRatio,
          resolution: settings.resolution,
          fps: settings.fps,
          include_subtitles: segments.length > 0,
          denoise: false,
        },
        accessToken
      );
      setJobs((prev) => [job, ...prev]);
      setSubTab("queue");
      setActionInfo("FFmpeg MP4 render queued on Celery worker.");
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Failed to queue render.");
    }
  }

  async function handleRetryJob(jobId: string) {
    setActionError(null);
    try {
      const retried = await aiEngineService.retryJob(jobId, accessToken);
      setJobs((prev) => prev.map((j) => (j.id === jobId ? retried : j)));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : "Retry failed.");
    }
  }

  const latestCompletedRender = jobs.find(
    (j) => j.job_type === "video_render" && j.status === "completed" && j.output_key
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Sub-module Pill Switcher */}
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#0B0D14] p-1 text-[10px]">
        {(
          [
            { id: "analysis", label: "Analyze" },
            { id: "silence", label: "Silence" },
            { id: "transcript", label: "Speech" },
            { id: "captions", label: "Captions" },
            { id: "scenes", label: "Scenes" },
            { id: "shorts", label: "Shorts" },
            { id: "queue", label: `Queue (${jobs.length})` },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSubTab(item.id)}
            className={cn(
              "rounded px-1.5 py-1 font-medium transition-colors",
              subTab === item.id
                ? "bg-[var(--brand-primary)] text-white"
                : "text-slate-400 hover:text-white"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {actionError ? (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 p-2 text-[11px] text-red-300">
          {actionError}
        </div>
      ) : null}
      {actionInfo ? (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2 text-[11px] text-emerald-300">
          {actionInfo}
        </div>
      ) : null}

      {/* MODULE 1: VIDEO ANALYSIS */}
      {subTab === "analysis" ? (
        <div className="space-y-3">
          <Button
            type="button"
            variant="gradient"
            size="sm"
            disabled={analysisRunning}
            className="w-full"
            onClick={() => void handleRunAnalysis()}
          >
            <Activity className="h-3.5 w-3.5" />
            {analysisRunning ? "Video Analysis Running..." : "Run FFmpeg Video Analysis"}
          </Button>

          {analysisResult?.metadata ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 font-mono text-[10px] space-y-1">
              <p className="text-slate-400 uppercase">Extracted Stream Telemetry</p>
              <p className="text-white">
                {String((analysisResult.metadata as Record<string, unknown>).width)}×
                {String((analysisResult.metadata as Record<string, unknown>).height)} •{" "}
                {String((analysisResult.metadata as Record<string, unknown>).fps)} FPS •{" "}
                {String((analysisResult.metadata as Record<string, unknown>).duration_seconds)}s
              </p>
              <p className="text-slate-400">
                Codec:{" "}
                {String(
                  (analysisResult.metadata as Record<string, unknown>).video_codec ??
                    (analysisResult.metadata as Record<string, unknown>).codec
                )}
                {(analysisResult.metadata as Record<string, unknown>).audio_codec
                  ? ` / ${String((analysisResult.metadata as Record<string, unknown>).audio_codec)}`
                  : ""}
              </p>
            </div>
          ) : null}

          {waveform.length > 0 ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 space-y-1.5">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold text-slate-300">
                <AudioWaveform className="h-3.5 w-3.5 text-emerald-400" />
                Audio Waveform ({waveform.length} peaks)
              </p>
              <div className="flex h-12 items-end gap-[1px] overflow-hidden rounded bg-[#141722] p-1">
                {waveform.slice(0, 80).map((val, idx) => (
                  <div
                    key={idx}
                    className="flex-1 bg-emerald-400/80"
                    style={{ height: `${Math.max(8, Math.round(val * 100))}%` }}
                  />
                ))}
              </div>
            </div>
          ) : null}

          {storyboard?.object_key ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 space-y-1.5">
              <p className="text-[10px] font-semibold text-slate-300">
                OpenCV Thumbnail Storyboard ({storyboard.frame_count ?? 0} frames)
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getMediaStreamUrl(storyboard.object_key, accessToken)}
                alt="Video thumbnail storyboard"
                className="w-full rounded border border-slate-800 object-contain"
              />
            </div>
          ) : null}

          {thumbnails.length > 0 ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 space-y-1.5">
              <p className="text-[10px] font-semibold text-slate-300">
                Frame Thumbnails ({thumbnails.length})
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {thumbnails.map((th) => (
                  <button
                    key={th.index}
                    type="button"
                    onClick={() => onSeekTo(th.timestamp_sec)}
                    className="group relative overflow-hidden rounded border border-slate-800 text-left hover:border-[var(--brand-primary)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getMediaStreamUrl(th.object_key, accessToken)}
                      alt={`Frame @ ${th.timestamp_sec}s`}
                      className="h-12 w-full object-cover"
                    />
                    <span className="absolute bottom-0.5 right-0.5 rounded bg-black/75 px-1 font-mono text-[9px] text-white">
                      {th.timestamp_sec}s
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {audioKey ? (
            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 space-y-1.5">
              <p className="text-[10px] font-semibold text-slate-300">Extracted 16kHz WAV Track</p>
              <audio
                controls
                src={getMediaStreamUrl(audioKey, accessToken)}
                className="h-8 w-full"
              />
            </div>
          ) : null}

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={renderRunning}
            className="w-full border-slate-700 bg-white/5 text-slate-200"
            onClick={() => void handleRenderMp4()}
          >
            <Video className="h-3.5 w-3.5" />
            {renderRunning ? "Render in Progress..." : "Render Timeline to MP4"}
          </Button>
        </div>
      ) : null}

      {/* MODULE 2: SILENCE & SPEECH DETECTION (Silero VAD + FFmpeg Review & Preview) */}
      {subTab === "silence" ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
            <div>
              <label className="text-[10px] text-slate-400">
                Silero VAD Threshold ({vadThreshold.toFixed(2)})
              </label>
              <input
                type="range"
                aria-label="Silero VAD Threshold"
                min={0.15}
                max={0.85}
                step={0.05}
                value={vadThreshold}
                onChange={(e) => setVadThreshold(Number(e.target.value))}
                className="w-full accent-[var(--brand-primary)]"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-400">
                Min Silence ({minSilenceMs}ms)
              </label>
              <input
                type="range"
                aria-label="Minimum Silence Milliseconds"
                min={250}
                max={2500}
                step={50}
                value={minSilenceMs}
                onChange={(e) => setMinSilenceMs(Number(e.target.value))}
                className="w-full accent-[var(--brand-primary)]"
              />
            </div>
          </div>

          <Button
            type="button"
            variant="gradient"
            size="sm"
            className="w-full"
            disabled={detectingSilence}
            onClick={() => void handleDetectSilence()}
          >
            <VolumeX className="h-3.5 w-3.5" />
            {detectingSilence ? "Running Silero VAD..." : "Detect Speech, Pauses & Silence"}
          </Button>

          {sileroResult ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[10px]">
                <div className="rounded border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-200">
                  <p className="text-[9px] uppercase text-emerald-400">Speech</p>
                  <p className="font-semibold">{sileroResult.speech_intervals.length}</p>
                </div>
                <div className="rounded border border-amber-500/30 bg-amber-500/10 p-1.5 text-amber-200">
                  <p className="text-[9px] uppercase text-amber-400">Pauses</p>
                  <p className="font-semibold">{sileroResult.pause_intervals.length}</p>
                </div>
                <div className="rounded border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-200">
                  <p className="text-[9px] uppercase text-rose-400">Silence</p>
                  <p className="font-semibold">{sileroResult.silence_intervals.length}</p>
                </div>
              </div>

              <p className="text-[10px] text-slate-400">
                Detector: <span className="font-mono text-slate-200">{sileroResult.detector}</span>.
                Review detected silent windows below before previewing or trimming:
              </p>

              <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {sileroResult.silence_intervals.map((s, idx) => (
                  <div
                    key={`${s.start}-${idx}`}
                    className="flex items-center justify-between rounded border border-slate-800 bg-[#0B0D14] px-2.5 py-1.5 text-[11px]"
                  >
                    <button
                      type="button"
                      onClick={() => onSeekTo(s.start)}
                      className="font-mono text-indigo-300 hover:underline"
                    >
                      {s.start}s – {s.end}s ({s.duration}s)
                    </button>
                    <label className="flex items-center gap-1 text-[10px] text-slate-300">
                      <input
                        type="checkbox"
                        checked={!excludedSilenceIdx.has(idx)}
                        onChange={() =>
                          setExcludedSilenceIdx((prev) => {
                            const next = new Set(prev);
                            if (next.has(idx)) next.delete(idx);
                            else next.add(idx);
                            return next;
                          })
                        }
                        className="accent-[var(--brand-primary)]"
                      />
                      Remove
                    </label>
                  </div>
                ))}
                {sileroResult.silence_intervals.length === 0 ? (
                  <p className="rounded border border-slate-800 bg-[#0B0D14] p-2 text-[10px] text-slate-400">
                    No extended silent regions above {minSilenceMs}ms detected.
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-slate-700 bg-white/5 text-slate-200"
                  disabled={previewingSilence || computedKeepSegments.length === 0}
                  onClick={() => void handlePreviewSilenceRemoval()}
                >
                  <Play className="h-3.5 w-3.5" />
                  {previewingSilence ? "Rendering..." : "Preview Cut"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  disabled={computedKeepSegments.length === 0}
                  onClick={() => {
                    if (onRequestConfirm) {
                      onRequestConfirm({
                        title: "Apply Silence Cut to V1",
                        message: `Replace current Main footage (V1) with ${computedKeepSegments.length} trimmed speech segment(s)? (Undo remains available.)`,
                        confirmLabel: "Apply Silence Cut",
                        onConfirm: () => onApplySilenceRemoval(computedKeepSegments),
                      });
                    } else {
                      onApplySilenceRemoval(computedKeepSegments);
                    }
                  }}
                >
                  <Scissors className="h-3.5 w-3.5" />
                  Apply Cut
                </Button>
              </div>

              {silencePreview ? (
                <div className="space-y-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 p-2">
                  <div className="flex items-center justify-between text-[10px] text-indigo-200">
                    <span className="font-semibold">Silence-Removed Preview</span>
                    <span className="font-mono">
                      {silencePreview.original_duration_seconds}s →{" "}
                      {silencePreview.trimmed_duration_seconds}s (-{silencePreview.saved_seconds}s)
                    </span>
                  </div>
                  <video
                    controls
                    src={getMediaStreamUrl(silencePreview.preview_object_key, accessToken)}
                    className="aspect-video w-full rounded bg-black"
                  />
                </div>
              ) : null}
            </div>
          ) : silenceResult ? (
            <div className="space-y-2">
              <p className="font-mono text-[10px] text-slate-400">
                {silenceResult.silent_intervals.length} silent region(s) •{" "}
                {silenceResult.total_silence_seconds}s dead air
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="w-full border-slate-700 bg-white/5 text-slate-200"
                disabled={silenceResult.keep_segments.length === 0}
                onClick={() => onApplySilenceRemoval(silenceResult.keep_segments)}
              >
                <Scissors className="h-3.5 w-3.5" />
                Apply Silence Removal to Timeline
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* MODULE 3: AI SPEECH TRANSCRIPTION (Faster-Whisper + Word Timestamps + Tamil/English) */}
      {subTab === "transcript" ? (
        <div className="space-y-3">
          <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5 text-[10px] space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-300">Faster-Whisper STT</span>
              <Badge variant={step9cJob?.status === "completed" ? "success" : "default"}>
                {step9cJob?.model_name ?? "tiny (CPU int8)"}
              </Badge>
            </div>
            <p className="text-slate-400">{step9cJob?.stage_message ?? sttDetail}</p>
            {step9cJob?.detected_language ? (
              <p className="font-mono text-[10px] text-indigo-300">
                Detected: {step9cJob.detected_language.toUpperCase()}
                {step9cJob.language_probability !== null
                  ? ` (${Math.round(step9cJob.language_probability * 100)}% conf)`
                  : ""}
              </p>
            ) : null}
          </div>

          <div className="flex gap-2">
            <select
              aria-label="Transcription language"
              value={language}
              onChange={(e) => setLanguage(e.target.value as "auto" | "en" | "ta")}
              className="h-8 rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
            >
              <option value="auto">Auto Detect</option>
              <option value="en">English (en)</option>
              <option value="ta">Tamil (ta)</option>
            </select>
            <Button
              type="button"
              size="sm"
              variant="gradient"
              disabled={sttRunning}
              className="h-8 flex-1"
              onClick={() => void handleRunStt()}
            >
              <Mic className="h-3.5 w-3.5" />
              {sttRunning ? "Transcribing..." : "Run Whisper STT"}
            </Button>
          </div>

          {step9cJob && (step9cJob.status === "queued" || step9cJob.status === "processing") ? (
            <div className="space-y-1 rounded border border-indigo-500/30 bg-indigo-500/10 p-2">
              <div className="flex justify-between font-mono text-[10px] text-indigo-200">
                <span>{step9cJob.stage_message}</span>
                <span>{step9cJob.progress}%</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-[var(--brand-primary)] transition-all"
                  style={{ width: `${step9cJob.progress}%` }}
                />
              </div>
            </div>
          ) : null}

          <div className="rounded border border-amber-500/25 bg-amber-500/5 px-2 py-1.5 text-[10px] text-amber-200/90">
            {step9cJob?.model_limitations ??
              "Note: Whisper tiny/base CPU models provide accurate English transcription; Tamil (தமிழ்) and mixed Tamil-English speech may have lower recognition accuracy and can be corrected inline below."}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] font-semibold uppercase text-slate-400">
                Synced Transcript ({segments.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowImportBox((v) => !v)}
                  className="inline-flex items-center gap-1 text-[10px] text-emerald-300 hover:underline"
                >
                  <Upload className="h-3 w-3" />
                  Import SRT/VTT
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextSegs: Step9cSegment[] = [
                      ...segments,
                      {
                        id: `seg-${Date.now()}`,
                        start: segments.length > 0 ? segments[segments.length - 1].end : 0,
                        end: (segments.length > 0 ? segments[segments.length - 1].end : 0) + 2,
                        speaker: "Speaker 1",
                        language: language === "ta" ? "ta" : "en",
                        text:
                          language === "ta"
                            ? "வணக்கம்! GEN CUT AI."
                            : "New subtitle segment.",
                      },
                    ];
                    setSegments(nextSegs);
                    onApplyCaptionsToTimeline(nextSegs, captionStyle, false);
                  }}
                  className="text-[10px] text-indigo-300 hover:underline"
                >
                  + Add Line
                </button>
              </div>
            </div>

            {showImportBox ? (
              <div className="space-y-2 rounded-lg border border-slate-700 bg-[#0B0D14] p-2">
                <div className="flex items-center justify-between text-[10px] text-slate-300">
                  <span>Import .SRT or WebVTT (.vtt)</span>
                  <input
                    type="file"
                    accept=".srt,.vtt,text/vtt,text/plain"
                    aria-label="Upload subtitle file"
                    className="max-w-[165px] text-[10px] text-slate-300"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      void file.text().then((txt) => setImportContent(txt));
                    }}
                  />
                </div>
                <textarea
                  rows={3}
                  value={importContent}
                  onChange={(e) => setImportContent(e.target.value)}
                  placeholder="Paste SRT or WEBVTT cues here..."
                  className="w-full rounded border border-slate-800 bg-[#141722] p-1.5 font-mono text-[10px] text-white"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  className="h-7 w-full text-[11px]"
                  onClick={() => void handleImportSubtitles(importContent)}
                >
                  Apply Imported Subtitles
                </Button>
              </div>
            ) : null}

            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {segments.map((seg, idx) => {
                const isActive = playheadSec >= seg.start && playheadSec <= seg.end;
                return (
                  <div
                    key={seg.id}
                    data-active={isActive ? "true" : "false"}
                    className={cn(
                      "space-y-1.5 rounded border p-2 transition-colors",
                      isActive
                        ? "border-[var(--brand-primary)] bg-indigo-500/15"
                        : "border-slate-800 bg-[#0B0D14]"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => onSeekTo(seg.start)}
                        title="Click to seek video to this timestamp"
                        className="flex items-center gap-1.5 text-indigo-300 hover:underline"
                      >
                        <span>
                          {seg.start}s – {seg.end}s
                        </span>
                        {seg.speaker ? (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-slate-200">
                            {seg.speaker}
                          </span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete transcript segment ${idx + 1}`}
                        onClick={() => {
                          const nextSegs = segments.filter((_, i) => i !== idx);
                          setSegments(nextSegs);
                          onApplyCaptionsToTimeline(nextSegs, captionStyle, false);
                        }}
                        className="text-slate-500 hover:text-red-400"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                    <input
                      aria-label={`Transcript text ${idx + 1}`}
                      value={seg.text}
                      onChange={(e) => handleSegmentTextEdit(idx, e.target.value)}
                      className="h-7 w-full rounded border border-slate-800 bg-[#141722] px-2 text-xs text-white"
                    />
                    {seg.words && seg.words.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {seg.words.slice(0, 12).map((w, wIdx) => (
                          <button
                            key={`${w.word}-${wIdx}`}
                            type="button"
                            onClick={() => onSeekTo(w.start)}
                            className="rounded bg-[#141722] px-1 py-0.5 font-mono text-[9px] text-slate-300 hover:bg-indigo-500/30 hover:text-white"
                          >
                            {w.word}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={savingTranscript}
              className="w-full border-slate-700 bg-white/5 text-slate-200"
              onClick={() => void handleSaveTranscript()}
            >
              {savingTranscript ? "Saving..." : "Save Transcript & Update Subtitles"}
            </Button>
          </div>
        </div>
      ) : null}

      {/* MODULE 4: AUTO CAPTIONS (6 Styles + 8 Customizations + SRT/VTT Export) */}
      {subTab === "captions" ? (
        <div className="space-y-3">
          {/* 6 Style Presets */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Caption Style Presets
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(CAPTION_PRESETS) as CaptionPresetName[]).map((presetName) => {
                const active = captionStyle.preset === presetName;
                return (
                  <button
                    key={presetName}
                    type="button"
                    onClick={() => applyCaptionStyleUpdate(CAPTION_PRESETS[presetName])}
                    className={cn(
                      "rounded border px-1.5 py-1.5 text-[10px] font-medium transition-colors",
                      active
                        ? "border-[var(--brand-primary)] bg-indigo-500/20 text-white"
                        : "border-slate-800 bg-[#0B0D14] text-slate-300 hover:border-slate-700"
                    )}
                  >
                    {presetName}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 8 Customization Controls */}
          <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">1. Font Family</label>
                <select
                  aria-label="Caption font family"
                  value={captionStyle.font_family}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({ ...captionStyle, font_family: e.target.value })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                >
                  <option value="Inter">Inter</option>
                  <option value="JetBrains Mono">JetBrains Mono</option>
                  <option value="Arial">Arial</option>
                  <option value="Impact">Impact</option>
                  <option value="Noto Sans Tamil">Noto Sans Tamil</option>
                  <option value="Georgia">Georgia</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">2. Font Size (px)</label>
                <input
                  aria-label="Caption font size"
                  type="number"
                  min={14}
                  max={48}
                  value={captionStyle.font_size}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({
                      ...captionStyle,
                      font_size: Number(e.target.value) || 22,
                    })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-2 text-[11px] text-white"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">3. Text Color</label>
                <input
                  type="color"
                  aria-label="Caption text color"
                  value={captionStyle.text_color}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({ ...captionStyle, text_color: e.target.value })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722]"
                />
              </div>
              <div>
                <label className="text-[10px] text-slate-400">4. Background</label>
                <select
                  aria-label="Caption background"
                  value={captionStyle.background_color}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({ ...captionStyle, background_color: e.target.value })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                >
                  {BACKGROUND_PRESETS.map((bg) => (
                    <option key={bg.label} value={bg.value}>
                      {bg.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">5. Position</label>
                <select
                  aria-label="Caption position"
                  value={captionStyle.position}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({
                      ...captionStyle,
                      position: e.target.value as "bottom" | "middle" | "top",
                    })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                >
                  <option value="bottom">Bottom Safe Zone</option>
                  <option value="middle">Center Frame</option>
                  <option value="top">Top Overlay</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">
                  6. Stroke ({captionStyle.stroke_width}px)
                </label>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <input
                    aria-label="Caption stroke width"
                    type="number"
                    min={0}
                    max={4}
                    value={captionStyle.stroke_width}
                    onChange={(e) =>
                      applyCaptionStyleUpdate({
                        ...captionStyle,
                        stroke_width: Number(e.target.value) || 0,
                      })
                    }
                    className="h-7 w-14 rounded border border-slate-800 bg-[#141722] px-2 text-[11px] text-white"
                  />
                  <input
                    type="color"
                    aria-label="Caption stroke color"
                    value={captionStyle.stroke_color}
                    onChange={(e) =>
                      applyCaptionStyleUpdate({ ...captionStyle, stroke_color: e.target.value })
                    }
                    className="h-7 flex-1 rounded border border-slate-800 bg-[#141722]"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-slate-400">7. Shadow</label>
                <select
                  aria-label="Caption shadow"
                  value={captionStyle.shadow}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({ ...captionStyle, shadow: e.target.value })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                >
                  {SHADOW_PRESETS.map((sh) => (
                    <option key={sh.label} value={sh.value}>
                      {sh.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[10px] text-slate-400">8. Animation</label>
                <select
                  aria-label="Caption animation"
                  value={captionStyle.animation}
                  onChange={(e) =>
                    applyCaptionStyleUpdate({
                      ...captionStyle,
                      animation: e.target.value as CaptionAnimationName,
                    })
                  }
                  className="mt-0.5 h-7 w-full rounded border border-slate-800 bg-[#141722] px-1.5 text-[11px] text-white"
                >
                  <option value="fade">Fade</option>
                  <option value="pop">Pop</option>
                  <option value="typewriter">Typewriter</option>
                  <option value="karaoke-sweep">Karaoke Sweep</option>
                  <option value="none">None</option>
                </select>
              </div>
            </div>
          </div>

          <Button
            type="button"
            variant="gradient"
            size="sm"
            className="w-full"
            disabled={segments.length === 0}
            onClick={() => {
              onApplyCaptionsToTimeline(segments, captionStyle, true);
              void handleSaveTranscript();
            }}
          >
            <Captions className="h-3.5 w-3.5" />
            Sync Captions to C1 Track
          </Button>

          <div className="grid grid-cols-3 gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-slate-700 bg-white/5 text-[10px] text-slate-200"
              onClick={() => void handleExportSubtitles("srt")}
            >
              <Download className="h-3 w-3" />
              .SRT
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-slate-700 bg-white/5 text-[10px] text-slate-200"
              onClick={() => void handleExportSubtitles("vtt")}
            >
              <Download className="h-3 w-3" />
              .VTT
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="border-slate-700 bg-white/5 text-[10px] text-slate-200"
              onClick={() => void handleRenderMp4()}
            >
              Burn MP4
            </Button>
          </div>
        </div>
      ) : null}

      {/* MODULE 5: SMART SCENE DETECTION */}
      {subTab === "scenes" ? (
        <div className="space-y-3">
          {scenes.length > 0 ? (
            <>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {scenes.map((sc) => (
                  <div
                    key={sc.id}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-[#0B0D14] p-2"
                  >
                    {sc.thumbnail_key ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={getMediaStreamUrl(sc.thumbnail_key, accessToken)}
                        alt={`Scene ${sc.index}`}
                        className="h-11 w-16 shrink-0 rounded object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded bg-[#141722]">
                        <Film className="h-4 w-4 text-slate-500" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-white">Scene {sc.index}</p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {sc.start_sec}s – {sc.end_sec}s ({sc.duration_sec}s)
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSeekTo(sc.start_sec)}
                      className="rounded bg-white/5 px-2 py-1 text-[10px] text-indigo-300 hover:bg-white/10"
                    >
                      Seek
                    </button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full border-slate-700 bg-white/5 text-slate-200"
                onClick={() => {
                  if (onRequestConfirm) {
                    onRequestConfirm({
                      title: "Load Scene Cuts onto V1",
                      message: `Replace current Main footage (V1) clips with ${scenes.length} detected scene cut(s)? (Undo remains available.)`,
                      confirmLabel: "Load Scenes",
                      onConfirm: () => onApplyScenesToTimeline(scenes),
                    });
                  } else {
                    onApplyScenesToTimeline(scenes);
                  }
                }}
              >
                <Scissors className="h-3.5 w-3.5" />
                Load Detected Scenes onto V1
              </Button>
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-400">
              Run Video Analysis first to extract real FFmpeg scene cuts & JPG thumbnails.
            </div>
          )}
        </div>
      ) : null}

      {/* MODULE 6: AI SHORTS GENERATOR */}
      {subTab === "shorts" ? (
        <div className="space-y-3">
          <div className="flex gap-2">
            <select
              aria-label="Shorts aspect ratio"
              value={shortsRatio}
              onChange={(e) => setShortsRatio(e.target.value as "9:16" | "16:9" | "1:1" | "4:5")}
              className="h-8 rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
            >
              <option value="9:16">9:16 Vertical</option>
              <option value="4:5">4:5 Portrait</option>
              <option value="16:9">16:9 Landscape</option>
              <option value="1:1">1:1 Square</option>
            </select>
            <Button
              type="button"
              variant="gradient"
              size="sm"
              className="flex-1 h-8"
              disabled={loadingShorts}
              onClick={() => void handleSuggestShorts()}
            >
              {loadingShorts ? "Analyzing..." : "Generate Shorts"}
            </Button>
          </div>

          {shortCandidates.map((cand) => (
            <div
              key={cand.id}
              className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-white">{cand.title}</span>
                <Badge variant="default" className="font-mono text-[10px]">
                  {cand.aspect_ratio} • {cand.duration_sec}s
                </Badge>
              </div>
              <p className="text-[11px] text-slate-400">{cand.excerpt}</p>
              <div className="flex gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 flex-1 border-slate-700 bg-white/5 text-[10px] text-slate-200"
                  onClick={() => onSeekTo(cand.start_sec)}
                >
                  <Play className="h-3 w-3" />
                  Preview
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  className="h-7 flex-1 text-[10px]"
                  onClick={() => void handleRenderMp4(cand)}
                >
                  Export MP4
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* MODULE 7 & 8: PROCESSING QUEUE & MP4 PLAYBACK */}
      {subTab === "queue" ? (
        <div className="space-y-3">
          {latestCompletedRender?.output_key ? (
            <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                Latest Rendered MP4 Master
              </p>
              <video
                controls
                src={getMediaStreamUrl(latestCompletedRender.output_key, accessToken)}
                className="aspect-video w-full rounded bg-black"
              />
            </div>
          ) : null}

          {jobs.length > 0 ? (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="space-y-1.5 rounded-lg border border-slate-800 bg-[#0B0D14] p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold uppercase text-white">
                      {job.job_type.replace("_", " ")}
                    </span>
                    <Badge
                      variant={
                        job.status === "completed"
                          ? "success"
                          : job.status === "failed"
                            ? "danger"
                            : "default"
                      }
                    >
                      {job.status} • {job.progress}%
                    </Badge>
                  </div>

                  <p className="text-[11px] text-slate-400">{job.stage_message}</p>

                  {job.error_message ? (
                    <p className="rounded bg-red-500/10 p-1.5 text-[10px] text-red-300">
                      {job.error_message}
                    </p>
                  ) : null}

                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full bg-[var(--brand-primary)] transition-all"
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>

                  {job.status === "failed" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 w-full border-slate-700 bg-white/5 text-[10px] text-slate-200"
                      onClick={() => void handleRetryJob(job.id)}
                    >
                      <RotateCcw className="h-3 w-3" />
                      Retry Failed Job
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
              No background AI or render jobs queued yet.
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
