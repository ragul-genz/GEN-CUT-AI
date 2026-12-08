"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  HelpCircle,
  Play,
  Pause,
  Redo2,
  RefreshCw,
  Save,
  Settings,
  Undo2,
  X,
} from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import {
  aiEngineService,
  type SceneItem,
  type TranscriptSegment,
} from "@/services/ai-engine.service";
import {
  renderEngineService,
  type Step9eRenderJobStatus,
} from "@/services/render-engine.service";
import {
  CAPTION_PRESETS,
  type Step9cCaptionStyle,
  type Step9cSegment,
} from "@/services/speech-captions.service";
import { videoAnalysisService } from "@/services/video-analysis.service";
import { analysisService, type ProjectAnalysisReport } from "@/services/analysis.service";
import { projectsService, type BackendProject } from "@/services/projects.service";
import {
  getMediaStreamUrl,
  timelineService,
  type TimelineRevision,
} from "@/services/timeline.service";
import type { BrollAssetItem } from "@/services/broll.service";
import type { AspectRatio } from "@/types";
import type { AiSubModule } from "./ai-engine-panel";
import { LeftAssetBin, type ProjectMediaItem } from "./left-asset-bin";
import { MultiTrackTimeline } from "./multi-track-timeline";
import { ProgramMonitor } from "./program-monitor";
import { RightInspectorPanel, type RightPanelTab } from "./right-inspector-panel";
import {
  buildInitialTimeline,
  createClipDefaults,
  getSequenceDuration,
  reorderClipInDocument,
  splitClipInDocument,
  trackIdForKind,
} from "../timeline-utils";
import { runSmartTimelineAgent } from "../ai-timeline-agent";
import type {
  AssistantProposal,
  ExportQualityPreset,
  LibraryCatalogItem,
  PreviewResolution,
  TimelineDocument,
} from "../types";

export function TimelineWorkspace({ projectId }: { projectId: string }) {
  const { accessToken } = useAuth();

  const [project, setProject] = React.useState<BackendProject | null>(null);
  const [analysis, setAnalysis] = React.useState<ProjectAnalysisReport | null>(null);
  const [isPersisted, setIsPersisted] = React.useState(false);
  const [studioLoading, setStudioLoading] = React.useState(false);
  const [studioError, setStudioError] = React.useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = React.useState(0);

  const [doc, setDoc] = React.useState<TimelineDocument>(() =>
    buildInitialTimeline(projectId, null, null)
  );
  const [undoStack, setUndoStack] = React.useState<TimelineDocument[]>([]);
  const [redoStack, setRedoStack] = React.useState<TimelineDocument[]>([]);
  const [selectedClipId, setSelectedClipId] = React.useState<string | null>("clip-main-1");

  const [playheadSec, setPlayheadSec] = React.useState(0);
  const [isPlaying, setIsPlaying] = React.useState(false);
  const [playbackSpeed, setPlaybackSpeed] = React.useState(1);

  const [rightTab, setRightTab] = React.useState<RightPanelTab>("inspector");
  const [requestedEngineTab, setRequestedEngineTab] = React.useState<{
    tab: AiSubModule;
    nonce: number;
  } | null>(null);
  const [prefillBrainCommand, setPrefillBrainCommand] = React.useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const [pendingProposal, setPendingProposal] = React.useState<AssistantProposal | null>(null);
  const [assistantHistory, setAssistantHistory] = React.useState<string[]>([]);

  const [revisions, setRevisions] = React.useState<TimelineRevision[]>([]);
  const [version, setVersion] = React.useState(1);
  const [saveState, setSaveState] = React.useState<"idle" | "saving" | "saved" | "error">("idle");
  const [saveNote, setSaveNote] = React.useState("Ready");
  const [restoringRevisionId, setRestoringRevisionId] = React.useState<string | null>(null);

  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showExportModal, setShowExportModal] = React.useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = React.useState(false);
  const [exportQualityPreset, setExportQualityPreset] =
    React.useState<ExportQualityPreset>("high");
  const [exportBusy, setExportBusy] = React.useState(false);
  const [exportMessage, setExportMessage] = React.useState<string | null>(null);
  const [exportRenderJob, setExportRenderJob] = React.useState<Step9eRenderJobStatus | null>(null);
  const [burnSubtitles, setBurnSubtitles] = React.useState(true);
  const [subtitleExportMode, setSubtitleExportMode] = React.useState<"both" | "srt" | "vtt" | "none">("both");
  const [renderHistory, setRenderHistory] = React.useState<Step9eRenderJobStatus[]>([]);

  const [waveformPeaks, setWaveformPeaks] = React.useState<number[]>([]);
  const [scenes, setScenes] = React.useState<SceneItem[]>([]);
  const [audioKey, setAudioKey] = React.useState<string | null>(null);
  const [transcriptSegments, setTranscriptSegments] = React.useState<Step9cSegment[]>([]);
  const [analysisMetadata, setAnalysisMetadata] = React.useState<{
    width?: number;
    height?: number;
  } | null>(null);
  const [sidebarAnalysisBusy, setSidebarAnalysisBusy] = React.useState(false);
  const [captionStyle, setCaptionStyle] = React.useState<
    Partial<Step9cCaptionStyle> | undefined
  >(CAPTION_PRESETS.Modern);

  const [confirmDialog, setConfirmDialog] = React.useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

  const [extraMedia, setExtraMedia] = React.useState<ProjectMediaItem[]>([]);
  const clipCounterRef = React.useRef(10);
  const autoSaveTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirtyRef = React.useRef(false);
  const editSeqRef = React.useRef(0);
  const docRef = React.useRef(doc);

  React.useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  // Hydrate project, analysis, Step 9B scenes/waveform, Step 9C captions, Step 9E renders & timeline
  React.useEffect(() => {
    if (!accessToken || accessToken === "dev-mock-token") return;
    let active = true;

    async function loadStudio() {
      setStudioLoading(true);
      setStudioError(null);
      try {
        const proj = await projectsService.getById(projectId, accessToken);
        if (!active) return;
        setProject(proj);
        setIsPersisted(true);

        const [analysisRes, timelineRes, aiJobs, tr, rHistory] = await Promise.all([
          analysisService.getAnalysisOptional(projectId, accessToken).catch(() => null),
          timelineService.get(projectId, accessToken).catch(() => null),
          aiEngineService.listJobs(projectId, accessToken).catch(() => []),
          aiEngineService.getTranscript(projectId, accessToken).catch(() => null),
          renderEngineService.listHistory(projectId, accessToken).catch(() => []),
        ]);
        if (!active) return;

        setAnalysis(analysisRes);
        const seed = buildInitialTimeline(projectId, proj, analysisRes);

        if (dirtyRef.current && docRef.current.clips.length > 0) {
          // Preserve recovered local crash-recovery draft instead of overwriting with older server state
          setVersion(timelineRes?.version ?? 1);
          setRevisions(timelineRes?.revisions ?? []);
          setSaveNote("Recovered unsaved draft");
          setSaveState("idle");
        } else if (
          timelineRes &&
          Array.isArray(timelineRes.timeline_state?.clips) &&
          Array.isArray(timelineRes.timeline_state?.tracks)
        ) {
          const loadedDoc: TimelineDocument = {
            settings: { ...seed.settings, ...timelineRes.timeline_state.settings },
            tracks: timelineRes.timeline_state.tracks,
            clips: timelineRes.timeline_state.clips,
            zoomPxPerSec: Number(timelineRes.timeline_state.zoomPxPerSec ?? seed.zoomPxPerSec),
          };
          docRef.current = loadedDoc;
          setDoc(loadedDoc);
          setSelectedClipId(loadedDoc.clips[0]?.id ?? null);
          setVersion(timelineRes.version);
          setRevisions(timelineRes.revisions ?? []);
          setSaveNote(`Synced v${timelineRes.version}`);
          setSaveState("saved");
        } else {
          docRef.current = seed;
          setDoc(seed);
          setSelectedClipId(seed.clips[0]?.id ?? null);
          setRevisions(timelineRes?.revisions ?? []);
        }

        const latestAnalysis = aiJobs.find(
          (j) =>
            (j.job_type === "video_analysis" || j.job_type === "video_analysis_step9b") &&
            j.status === "completed"
        );
        if (latestAnalysis?.result_payload) {
          const payload = latestAnalysis.result_payload;
          if (Array.isArray(payload.waveform)) setWaveformPeaks(payload.waveform as number[]);
          if (Array.isArray(payload.scenes)) setScenes(payload.scenes as SceneItem[]);
          if (typeof payload.audio_object_key === "string") setAudioKey(payload.audio_object_key);
          const meta = payload.metadata as Record<string, unknown> | undefined;
          if (meta) {
            setAnalysisMetadata({
              width: typeof meta.width === "number" ? meta.width : undefined,
              height: typeof meta.height === "number" ? meta.height : undefined,
            });
          }
        }
        setSidebarAnalysisBusy(
          aiJobs.some(
            (j) =>
              (j.job_type === "video_analysis" || j.job_type === "video_analysis_step9b") &&
              (j.status === "queued" || j.status === "processing")
          )
        );

        if (tr) {
          if (Array.isArray(tr.segments) && tr.segments.length > 0) {
            setTranscriptSegments(tr.segments);
          }
          if (tr.caption_style) {
            setCaptionStyle((prev) => ({ ...(prev ?? {}), ...tr.caption_style }));
          }
        }

        if (rHistory.length > 0) {
          setRenderHistory(rHistory);
          setExportRenderJob(rHistory[0]);
        }
      } catch (err) {
        const isUuid =
          /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId);
        if (isUuid && active) {
          setStudioError(
            err instanceof Error ? err.message : "Failed to load project workspace from backend."
          );
        }
      } finally {
        if (active) setStudioLoading(false);
      }
    }

    void loadStudio();
    return () => {
      active = false;
    };
  }, [projectId, accessToken, reloadNonce]);

  const totalDurationSec = React.useMemo(() => getSequenceDuration(doc.clips), [doc.clips]);

  // Playback engine
  React.useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = 50;
    const timer = setInterval(() => {
      setPlayheadSec((prev) => {
        const next = prev + (intervalMs / 1000) * playbackSpeed;
        if (next >= totalDurationSec) {
          setIsPlaying(false);
          return 0;
        }
        return Number(next.toFixed(2));
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isPlaying, playbackSpeed, totalDurationSec]);

  const writeLocalDraft = React.useCallback(
    (targetDoc: TimelineDocument) => {
      if (typeof window === "undefined") return;
      const key = `gencut_draft_${projectId}`;
      const payload = JSON.stringify({
        savedAt: Date.now(),
        editSeq: editSeqRef.current,
        doc: targetDoc,
      });
      try {
        window.localStorage.setItem(key, payload);
      } catch {
        // Handle QuotaExceededError by pruning older project drafts first
        try {
          for (let i = window.localStorage.length - 1; i >= 0; i--) {
            const k = window.localStorage.key(i);
            if (k && k.startsWith("gencut_draft_") && k !== key) {
              window.localStorage.removeItem(k);
            }
          }
          window.localStorage.setItem(key, payload);
        } catch {
          // Storage full; keep in-memory state safely without crashing
        }
      }
    },
    [projectId]
  );

  const clearLocalDraft = React.useCallback(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(`gencut_draft_${projectId}`);
    } catch {
      // Ignore storage errors
    }
  }, [projectId]);

  const persistRef = React.useRef<
    ((targetDoc: TimelineDocument, options: { createRevision: boolean; label: string }) => Promise<void>) | null
  >(null);

  const persistTimeline = React.useCallback(
    async (
      targetDoc: TimelineDocument,
      options: { createRevision: boolean; label: string }
    ) => {
      const seqAtSaveStart = editSeqRef.current;
      writeLocalDraft(targetDoc);

      if (!isPersisted || !accessToken || accessToken === "dev-mock-token") {
        if (editSeqRef.current === seqAtSaveStart) {
          dirtyRef.current = false;
        }
        setSaveState("saved");
        setSaveNote("Local draft saved");
        return;
      }

      setSaveState("saving");
      setSaveNote(options.createRevision ? "Saving snapshot..." : "Auto-saving...");
      try {
        const saved = await timelineService.save(
          projectId,
          {
            timeline_state: targetDoc,
            title: targetDoc.settings.title,
            create_revision: options.createRevision,
            revision_label: options.label,
          },
          accessToken
        );
        setVersion(saved.version);
        setRevisions(saved.revisions ?? []);
        if (editSeqRef.current === seqAtSaveStart) {
          dirtyRef.current = false;
          clearLocalDraft();
          setSaveState("saved");
          setSaveNote(`Saved v${saved.version}`);
        } else {
          // Newer edits arrived while save request was in flight
          setSaveState("idle");
          setSaveNote("Unsaved edits");
        }
      } catch {
        setSaveState("error");
        setSaveNote("Save retry pending");
        if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
        retryTimerRef.current = setTimeout(() => {
          if (dirtyRef.current) {
            void persistRef.current?.(docRef.current, { createRevision: false, label: "Auto-save retry" });
          }
        }, 5000);
      }
    },
    [isPersisted, accessToken, projectId, writeLocalDraft, clearLocalDraft]
  );

  React.useEffect(() => {
    persistRef.current = persistTimeline;
  }, [persistTimeline]);

  // Restore any interrupted local crash-recovery draft asynchronously on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = window.localStorage.getItem(`gencut_draft_${projectId}`);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { savedAt?: number; doc?: TimelineDocument };
        if (parsed?.doc && Array.isArray(parsed.doc.clips) && Array.isArray(parsed.doc.tracks)) {
          docRef.current = parsed.doc;
          dirtyRef.current = true;
          setDoc(parsed.doc);
          setSaveState("idle");
          setSaveNote("Recovered unsaved draft");
        }
      } catch {
        // Ignore malformed local draft
      }
    });
    return () => {
      active = false;
    };
  }, [projectId]);

  // Flush unsaved draft to localStorage before tab close or refresh
  React.useEffect(() => {
    function handleBeforeUnload() {
      if (dirtyRef.current) {
        writeLocalDraft(docRef.current);
      }
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
    };
  }, [writeLocalDraft]);

  // Debounced auto-save whenever document mutates
  React.useEffect(() => {
    if (!dirtyRef.current || !doc.settings.autoSaveEnabled) return;
    writeLocalDraft(doc);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      void persistTimeline(doc, { createRevision: true, label: "Auto-save" });
    }, 2200);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [doc, persistTimeline, writeLocalDraft]);

  const applyDocChange = React.useCallback(
    (updater: (prev: TimelineDocument) => TimelineDocument, commitHistory = true) => {
      const prev = docRef.current;
      const next = updater(prev);
      if (next === prev) return;
      editSeqRef.current += 1;
      dirtyRef.current = true;
      docRef.current = next;
      setSaveState("idle");
      setSaveNote("Unsaved edits");
      if (commitHistory) {
        setUndoStack((stack) => [...stack.slice(-39), prev]);
        setRedoStack([]);
      }
      setDoc(next);
    },
    []
  );

  const handleUndo = React.useCallback(() => {
    if (undoStack.length === 0) return;
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s, doc]);
    dirtyRef.current = true;
    setDoc(previous);
    setSaveNote("Undid step");
  }, [undoStack, doc]);

  const handleRedo = React.useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s, doc]);
    dirtyRef.current = true;
    setDoc(next);
    setSaveNote("Redid step");
  }, [redoStack, doc]);

  const handleSplitAtPlayhead = React.useCallback(() => {
    if (!selectedClipId) return;
    applyDocChange((prev) => splitClipInDocument(prev, selectedClipId, playheadSec) ?? prev, true);
  }, [selectedClipId, playheadSec, applyDocChange]);

  const executeDeleteClip = React.useCallback(
    (clipId: string) => {
      const target = doc.clips.find((c) => c.id === clipId);
      if (!target) return;
      const track = doc.tracks.find((t) => t.id === target.trackId);
      if (track?.locked) return;

      applyDocChange(
        (prev) => ({ ...prev, clips: prev.clips.filter((c) => c.id !== clipId) }),
        true
      );
      if (selectedClipId === clipId) {
        setSelectedClipId(null);
      }
    },
    [doc.clips, doc.tracks, selectedClipId, applyDocChange]
  );

  const handleDeleteClip = React.useCallback(
    (clipId: string) => {
      const target = doc.clips.find((c) => c.id === clipId);
      if (!target) return;
      const track = doc.tracks.find((t) => t.id === target.trackId);
      if (track?.locked) return;

      setConfirmDialog({
        title: "Delete Timeline Clip",
        message: `Remove "${target.title}" from track ${track?.label ?? target.kind}? You can still restore it with Undo.`,
        confirmLabel: "Confirm Delete",
        onConfirm: () => executeDeleteClip(clipId),
      });
    },
    [doc.clips, doc.tracks, executeDeleteClip]
  );

  const handleReorderClip = React.useCallback(
    (direction: "earlier" | "later") => {
      if (!selectedClipId) return;
      applyDocChange(
        (prev) => reorderClipInDocument(prev, selectedClipId, direction) ?? prev,
        true
      );
    },
    [selectedClipId, applyDocChange]
  );

  // Keyboard shortcuts for Studio productivity
  React.useEffect(() => {
    function onKeyDown(ev: KeyboardEvent) {
      const el = ev.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) {
        return;
      }

      if (ev.code === "Space") {
        ev.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "s") {
        ev.preventDefault();
        void persistTimeline(doc, {
          createRevision: true,
          label: `Shortcut save v${version + 1}`,
        });
      } else if (
        (ev.ctrlKey || ev.metaKey) &&
        ((ev.key.toLowerCase() === "z" && ev.shiftKey) || ev.key.toLowerCase() === "y")
      ) {
        ev.preventDefault();
        handleRedo();
      } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
        ev.preventDefault();
        handleUndo();
      } else if (ev.key.toLowerCase() === "s" && !ev.ctrlKey && !ev.metaKey) {
        ev.preventDefault();
        handleSplitAtPlayhead();
      } else if ((ev.key === "Delete" || ev.key === "Backspace") && selectedClipId) {
        ev.preventDefault();
        handleDeleteClip(selectedClipId);
      } else if (ev.key === "ArrowLeft") {
        ev.preventDefault();
        setPlayheadSec((p) => Math.max(0, Number((p - (ev.shiftKey ? 2 : 0.5)).toFixed(2))));
      } else if (ev.key === "ArrowRight") {
        ev.preventDefault();
        setPlayheadSec((p) =>
          Math.min(totalDurationSec, Number((p + (ev.shiftKey ? 2 : 0.5)).toFixed(2)))
        );
      } else if (ev.key === "=" || ev.key === "+") {
        ev.preventDefault();
        applyDocChange(
          (prev) => ({ ...prev, zoomPxPerSec: Math.min(160, prev.zoomPxPerSec + 14) }),
          false
        );
      } else if (ev.key === "-") {
        ev.preventDefault();
        applyDocChange(
          (prev) => ({ ...prev, zoomPxPerSec: Math.max(24, prev.zoomPxPerSec - 14) }),
          false
        );
      } else if (ev.key === "?") {
        ev.preventDefault();
        setShowShortcutsModal((v) => !v);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleDeleteClip,
    persistTimeline,
    applyDocChange,
    doc,
    version,
    selectedClipId,
    totalDurationSec,
  ]);

  const projectMediaList: ProjectMediaItem[] = React.useMemo(() => {
    const raw: ProjectMediaItem[] = (project?.raw_assets ?? []).map((item, idx) => ({
      filename: String(item.filename ?? `RAW Clip ${idx + 1}`),
      objectKey: typeof item.object_key === "string" ? item.object_key : undefined,
      durationSec: Math.max(1.5, Number(item.duration_seconds ?? 4)),
      width: typeof item.width === "number" ? item.width : undefined,
      height: typeof item.height === "number" ? item.height : undefined,
    }));
    const seen = new Set(raw.map((r) => `${r.filename}:${r.objectKey ?? ""}`));
    const merged: ProjectMediaItem[] = [...raw];
    for (const ext of extraMedia) {
      const key = `${ext.filename}:${ext.objectKey ?? ""}`;
      if (!seen.has(key)) {
        seen.add(key);
        merged.push(ext);
      }
    }
    if (merged.length === 0) {
      merged.push({
        filename: `${project?.title ?? projectId}_master.mp4`,
        durationSec: 4.5,
        width: 1920,
        height: 1080,
      });
    }
    return merged;
  }, [project, extraMedia, projectId]);

  function handleInsertProjectMedia(media: ProjectMediaItem) {
    clipCounterRef.current += 1;
    const newClip = createClipDefaults({
      id: `clip-media-${clipCounterRef.current}`,
      trackId: trackIdForKind("main", doc.tracks),
      kind: "main",
      title: media.filename,
      objectKey: media.objectKey,
      startSec: Number(playheadSec.toFixed(2)),
      durationSec: media.durationSec,
      sourceDurationSec: media.durationSec,
    });
    applyDocChange((prev) => ({ ...prev, clips: [...prev.clips, newClip] }), true);
    setSelectedClipId(newClip.id);
    setRightTab("inspector");
  }

  function handleInsertBrollAsset(asset: BrollAssetItem, suggestedDurationSec?: number) {
    const targetTrack = trackIdForKind("broll", doc.tracks);
    const clipId = `clip-broll-${Date.now()}`;
    const duration = Math.max(
      1.0,
      Math.min(asset.duration_seconds, suggestedDurationSec ?? Math.min(4.0, asset.duration_seconds))
    );
    const nextClip = createClipDefaults({
      id: clipId,
      trackId: targetTrack,
      kind: "broll",
      title: asset.title,
      objectKey: asset.object_key,
      startSec: Number(playheadSec.toFixed(2)),
      trimInSec: 0,
      durationSec: Number(duration.toFixed(2)),
      sourceDurationSec: asset.duration_seconds,
      transitionIn: { type: "Cross Dissolve", durationSec: 0.25 },
    });
    applyDocChange((prev) => ({ ...prev, clips: [...prev.clips, nextClip] }), true);
    setSelectedClipId(clipId);
    setRightTab("inspector");
  }

  function handleReplaceSelectedWithBroll(asset: BrollAssetItem) {
    if (!selectedClipId) {
      handleInsertBrollAsset(asset);
      return;
    }
    applyDocChange(
      (prev) => ({
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === selectedClipId
            ? {
                ...c,
                title: asset.title,
                objectKey: asset.object_key,
                trimInSec: 0,
                durationSec: Math.min(c.durationSec, asset.duration_seconds),
                sourceDurationSec: asset.duration_seconds,
              }
            : c
        ),
      }),
      true
    );
    setRightTab("inspector");
  }

  function handleInsertCatalogItem(item: LibraryCatalogItem) {
    // Transition or Effect item applies directly to currently selected clip
    if (item.category === "transitions" && item.transitionType) {
      const targetId = selectedClipId ?? doc.clips[0]?.id;
      if (!targetId) return;
      applyDocChange(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  transitionIn: {
                    type: item.transitionType!,
                    durationSec: item.durationSec || 0.3,
                  },
                }
              : c
          ),
        }),
        true
      );
      setRightTab("inspector");
      return;
    }

    if (item.category === "effects" && item.effectName) {
      const targetId = selectedClipId ?? doc.clips[0]?.id;
      if (!targetId) return;
      applyDocChange(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === targetId
              ? { ...c, effects: Array.from(new Set([...c.effects, item.effectName!])) }
              : c
          ),
        }),
        true
      );
      setRightTab("inspector");
      return;
    }

    clipCounterRef.current += 1;
    const newClip = createClipDefaults({
      id: `clip-lib-${clipCounterRef.current}`,
      trackId: trackIdForKind(item.defaultTrack, doc.tracks),
      kind: item.defaultTrack,
      title: item.title,
      subtitleText:
        item.defaultTrack === "text" || item.defaultTrack === "captions" ? item.title : undefined,
      startSec: Number(playheadSec.toFixed(2)),
      durationSec: Math.max(0.5, item.durationSec),
    });
    applyDocChange((prev) => ({ ...prev, clips: [...prev.clips, newClip] }), true);
    setSelectedClipId(newClip.id);
    setRightTab("inspector");
  }

  const handleCommitClipTransform = React.useCallback(
    (
      clipId: string,
      patch: { startSec: number; durationSec: number; trimInSec: number },
      commitHistory: boolean
    ) => {
      applyDocChange(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        }),
        commitHistory
      );
    },
    [applyDocChange]
  );

  function handleProposeAssistantCommand(command: string) {
    setRightTab("assistant");
    void runSmartTimelineAgent(command, doc, selectedClipId, playheadSec, analysis).then(
      (proposal) => {
        setPendingProposal(proposal);
      }
    );
  }

  function handleApplyProposal() {
    if (!pendingProposal) return;
    const nextDoc = pendingProposal.nextDocument;
    applyDocChange(() => nextDoc, true);
    setAssistantHistory((h) => [pendingProposal.command, ...h]);
    if (nextDoc.clips.length > 0 && !nextDoc.clips.some((c) => c.id === selectedClipId)) {
      setSelectedClipId(nextDoc.clips[0].id);
    }
    const label = `AI: ${pendingProposal.command.slice(0, 48)}`;
    setPendingProposal(null);
    void persistTimeline(nextDoc, { createRevision: true, label });
  }

  async function handleRestoreRevision(revisionId: string) {
    if (!accessToken || accessToken === "dev-mock-token") return;
    setRestoringRevisionId(revisionId);
    try {
      const restored = await timelineService.restoreRevision(projectId, revisionId, accessToken);
      if (Array.isArray(restored.timeline_state?.clips)) {
        const nextDoc: TimelineDocument = {
          settings: { ...doc.settings, ...restored.timeline_state.settings },
          tracks: restored.timeline_state.tracks ?? doc.tracks,
          clips: restored.timeline_state.clips,
          zoomPxPerSec: Number(restored.timeline_state.zoomPxPerSec ?? doc.zoomPxPerSec),
        };
        setUndoStack((s) => [...s.slice(-39), doc]);
        setDoc(nextDoc);
        setVersion(restored.version);
        setRevisions(restored.revisions ?? []);
        setSaveState("saved");
        setSaveNote(`Restored v${restored.version}`);
      }
    } catch (err) {
      setStudioError(err instanceof Error ? err.message : "Failed to restore timeline revision.");
    } finally {
      setRestoringRevisionId(null);
    }
  }

  // Poll active Step 9E FFmpeg render job inside Export Modal
  React.useEffect(() => {
    if (
      !exportRenderJob ||
      (exportRenderJob.status !== "queued" && exportRenderJob.status !== "processing")
    ) {
      return;
    }
    const timer = setInterval(() => {
      void renderEngineService
        .getStatus(exportRenderJob.id, accessToken)
        .then((updated) => {
          setExportRenderJob(updated);
          if (updated.status === "completed") {
            setExportMessage(
              `Master MP4 rendered (${updated.output_width}x${updated.output_height}, ${updated.rendered_duration_seconds}s).`
            );
            void renderEngineService
              .listHistory(projectId, accessToken)
              .then(setRenderHistory)
              .catch(() => {});
          } else if (updated.status === "failed") {
            setExportMessage(`Render failed: ${updated.error_message ?? "Unknown error"}`);
          } else if (updated.status === "cancelled") {
            setExportMessage("Render safely cancelled.");
          }
        })
        .catch(() => {});
    }, 1000);
    return () => clearInterval(timer);
  }, [exportRenderJob, accessToken, projectId]);

  React.useEffect(() => {
    if (!showExportModal || !isPersisted || !accessToken || accessToken === "dev-mock-token") return;
    renderEngineService
      .listHistory(projectId, accessToken)
      .then((rows) => {
        setRenderHistory(rows);
        if (!exportRenderJob && rows.length > 0) {
          setExportRenderJob(rows[0]);
        }
      })
      .catch(() => {});
  }, [showExportModal, isPersisted, accessToken, projectId, exportRenderJob]);

  async function handleDownloadRenderArtifact(jobId: string, format: "mp4" | "srt" | "vtt") {
    try {
      const blob = await renderEngineService.downloadArtifactBlob(jobId, format, accessToken);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gencut_${projectId.slice(0, 8)}_${jobId.slice(0, 6)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : "Download failed.");
    }
  }

  async function handleCancelRender() {
    if (!exportRenderJob) return;
    setConfirmDialog({
      title: "Cancel Active Render",
      message: "Stop the in-progress FFmpeg render job? You can still retry it afterward.",
      confirmLabel: "Cancel Render",
      onConfirm: () => {
        void renderEngineService
          .cancel(exportRenderJob.id, accessToken)
          .then(async (res) => {
            setExportMessage(res.message);
            const updated = await renderEngineService.getStatus(exportRenderJob.id, accessToken);
            setExportRenderJob(updated);
          })
          .catch((err) => {
            setExportMessage(err instanceof Error ? err.message : "Cancel failed.");
          });
      },
    });
  }

  async function handleDeleteRenderItem(jobId: string) {
    setConfirmDialog({
      title: "Delete Exported Video",
      message: "Permanently remove this rendered video and subtitle artifact from project history?",
      confirmLabel: "Delete Export",
      onConfirm: () => {
        void renderEngineService
          .deleteExport(jobId, accessToken)
          .then(() => {
            setRenderHistory((prev) => prev.filter((r) => r.id !== jobId));
            if (exportRenderJob?.id === jobId) setExportRenderJob(null);
            setExportMessage("Export deleted cleanly.");
          })
          .catch((err) => {
            setExportMessage(err instanceof Error ? err.message : "Delete failed.");
          });
      },
    });
  }

  async function handleRetryRender() {
    if (!exportRenderJob) return;
    try {
      await renderEngineService.retry(exportRenderJob.id, accessToken);
      const updated = await renderEngineService.getStatus(exportRenderJob.id, accessToken);
      setExportRenderJob(updated);
      setExportMessage("Render job re-queued on Celery worker.");
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : "Retry failed.");
    }
  }

  const isRenderActive =
    exportBusy ||
    exportRenderJob?.status === "queued" ||
    exportRenderJob?.status === "processing";

  async function handleQueueExport() {
    if (isRenderActive) return;
    setExportBusy(true);
    setExportMessage(null);
    try {
      if (!isPersisted || !accessToken || accessToken === "dev-mock-token") {
        setExportMessage(
          `Preview export configuration verified (${doc.settings.aspectRatio}, ${doc.settings.resolution} @ ${doc.settings.fps} FPS, MP4 H.264). Save project to PostgreSQL to enqueue a real FFmpeg job.`
        );
        return;
      }
      await persistTimeline(doc, { createRevision: true, label: "Pre-export snapshot" });

      const visibleKinds = new Set(doc.tracks.filter((t) => t.visible).map((t) => t.kind));
      const audibleKinds = new Set(doc.tracks.filter((t) => !t.muted).map((t) => t.kind));

      const renderClips = doc.clips.filter((c) => {
        if (c.kind === "main" || c.kind === "broll") return Boolean(c.objectKey) && visibleKinds.has(c.kind);
        if (c.kind === "music" || c.kind === "voice" || c.kind === "sfx") {
          return Boolean(c.objectKey) && audibleKinds.has(c.kind);
        }
        if (c.kind === "captions") return Boolean(c.subtitleText?.trim()) && visibleKinds.has(c.kind);
        return false;
      });

      if (renderClips.some((c) => (c.kind === "main" || c.kind === "broll") && c.objectKey)) {
        const aspect =
          doc.settings.aspectRatio === "9:16" ||
          doc.settings.aspectRatio === "1:1" ||
          doc.settings.aspectRatio === "4:5"
            ? doc.settings.aspectRatio
            : "16:9";
        const started = await renderEngineService.start(
          {
            project_id: projectId,
            aspect_ratio: aspect,
            resolution: doc.settings.resolution,
            fps: doc.settings.fps,
            export_format: "mp4",
            subtitle_format: subtitleExportMode,
            burn_subtitles: burnSubtitles,
            denoise: doc.clips.some((c) => c.noiseReduction),
            clips: renderClips.map((c) => ({
              ...c,
              fadeInSec: c.fadeInSec ?? 0,
              fadeOutSec: c.fadeOutSec ?? 0,
            })),
            subtitle_style: captionStyle
              ? {
                  font_family: captionStyle.font_family,
                  font_size: captionStyle.font_size,
                  text_color: captionStyle.text_color,
                  background_color: captionStyle.background_color,
                  position: captionStyle.position,
                  stroke_color: captionStyle.stroke_color,
                  stroke_width: captionStyle.stroke_width,
                  shadow: captionStyle.shadow,
                }
              : undefined,
          },
          accessToken
        );
        const fullJob = await renderEngineService.getStatus(started.job_id, accessToken);
        setExportRenderJob(fullJob);
        setExportMessage(`Step 9E FFmpeg render ${started.job_id.slice(0, 8)} queued (${started.status}).`);
      } else {
        const res = await timelineService.queueExport(
          projectId,
          {
            aspect_ratio: doc.settings.aspectRatio,
            resolution: doc.settings.resolution,
            fps: doc.settings.fps,
            format: "mp4",
          },
          accessToken
        );
        setExportMessage(`Job ${res.job_id.slice(0, 8)} (${res.status}): ${res.message}`);
      }
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : "Failed to queue export job.");
    } finally {
      setExportBusy(false);
    }
  }

  const primaryObjectKey = React.useMemo(
    () =>
      doc.clips.find((c) => c.kind === "main" && c.objectKey)?.objectKey ??
      projectMediaList.find((m) => m.objectKey)?.objectKey,
    [doc.clips, projectMediaList]
  );

  const handleApplySilenceRemoval = React.useCallback(
    (keepSegments: Array<{ start: number; end: number; duration: number }>) => {
      if (keepSegments.length === 0) return;
      const sourceObj = primaryObjectKey;
      const sourceTitle =
        doc.clips.find((c) => c.kind === "main")?.title ?? "Speech Cut";
      let cursor = 0;
      const newMainClips = keepSegments.map((seg, idx) => {
        const clip = createClipDefaults({
          id: `clip-speech-${idx + 1}-${Math.round(seg.start * 100)}`,
          trackId: trackIdForKind("main", doc.tracks),
          kind: "main",
          title: `${sourceTitle} (Speech ${idx + 1})`,
          objectKey: sourceObj,
          startSec: Number(cursor.toFixed(2)),
          trimInSec: seg.start,
          durationSec: Math.max(0.25, Number(seg.duration.toFixed(2))),
          sourceDurationSec: Math.max(seg.end, seg.duration),
        });
        cursor += clip.durationSec;
        return clip;
      });
      applyDocChange(
        (prev) => ({
          ...prev,
          clips: [...prev.clips.filter((c) => c.kind !== "main"), ...newMainClips],
        }),
        true
      );
    },
    [primaryObjectKey, doc.clips, doc.tracks, applyDocChange]
  );

  const handleApplyCaptionsToTimeline = React.useCallback(
    (
      segments: Array<TranscriptSegment | Step9cSegment>,
      style: Partial<Step9cCaptionStyle>,
      commitHistory = true
    ) => {
      setCaptionStyle(style);
      const captionTrack = trackIdForKind("captions", doc.tracks);
      const isWordMode = style.mode === "word" || style.mode === "word-by-word";

      const nextCaps = isWordMode
        ? segments.flatMap((seg, segIdx) => {
            const words =
              "words" in seg && Array.isArray(seg.words) && seg.words.length > 0
                ? seg.words
                : seg.text
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .map((word, wIdx, arr) => {
                      const span = Math.max(0.25, seg.end - seg.start);
                      const step = span / Math.max(1, arr.length);
                      return {
                        word,
                        start: Number((seg.start + wIdx * step).toFixed(2)),
                        end: Number((seg.start + (wIdx + 1) * step).toFixed(2)),
                      };
                    });

            return words.map((w, wIdx) =>
              createClipDefaults({
                id: `clip-cap-word-${segIdx + 1}-${wIdx + 1}`,
                trackId: captionTrack,
                kind: "captions",
                title: w.word,
                subtitleText: w.word,
                startSec: w.start,
                durationSec: Math.max(0.2, Number((w.end - w.start).toFixed(2))),
              })
            );
          })
        : segments.map((seg, idx) =>
            createClipDefaults({
              id: `clip-cap-auto-${idx + 1}`,
              trackId: captionTrack,
              kind: "captions",
              title: seg.text.slice(0, 24) || `Caption ${idx + 1}`,
              subtitleText: seg.text,
              startSec: seg.start,
              durationSec: Math.max(0.4, Number((seg.end - seg.start).toFixed(2))),
            })
          );

      applyDocChange(
        (prev) => ({
          ...prev,
          clips: [...prev.clips.filter((c) => c.kind !== "captions"), ...nextCaps],
        }),
        commitHistory
      );
    },
    [doc.tracks, applyDocChange]
  );

  const handleApplyScenesToTimeline = React.useCallback(
    (scenes: SceneItem[]) => {
      if (scenes.length === 0) return;
      const mainTrack = trackIdForKind("main", doc.tracks);
      const sourceObj = primaryObjectKey;
      const sceneClips = scenes.map((sc) =>
        createClipDefaults({
          id: `clip-scene-${sc.index}`,
          trackId: mainTrack,
          kind: "main",
          title: `Scene ${sc.index}`,
          objectKey: sourceObj,
          startSec: sc.start_sec,
          trimInSec: sc.start_sec,
          durationSec: Math.max(0.25, sc.duration_sec),
          sourceDurationSec: Math.max(sc.end_sec, sc.duration_sec),
        })
      );
      applyDocChange(
        (prev) => ({
          ...prev,
          clips: [...prev.clips.filter((c) => c.kind !== "main"), ...sceneClips],
        }),
        true
      );
    },
    [doc.tracks, primaryObjectKey, applyDocChange]
  );

  const handleApplyBrainTimeline = React.useCallback(
    (nextTimeline: Partial<TimelineDocument>, label: string) => {
      applyDocChange(
        (prev) => ({
          ...prev,
          settings: { ...prev.settings, ...(nextTimeline.settings ?? {}) },
          tracks: Array.isArray(nextTimeline.tracks) ? nextTimeline.tracks : prev.tracks,
          clips: Array.isArray(nextTimeline.clips) ? nextTimeline.clips : prev.clips,
        }),
        true
      );
      setAssistantHistory((h) => [label, ...h.slice(0, 9)]);
      if (isPersisted && accessToken && accessToken !== "dev-mock-token") {
        timelineService
          .get(projectId, accessToken)
          .then((res) => {
            setRevisions(res.revisions);
            setVersion(res.version);
          })
          .catch(() => {});
      }
    },
    [applyDocChange, isPersisted, accessToken, projectId]
  );

  const supports4k = React.useMemo(() => {
    const maxW = Math.max(
      analysisMetadata?.width ?? 0,
      ...projectMediaList.map((m) => m.width ?? 0)
    );
    const maxH = Math.max(
      analysisMetadata?.height ?? 0,
      ...projectMediaList.map((m) => m.height ?? 0)
    );
    return maxW >= 3840 && maxH >= 2160;
  }, [analysisMetadata, projectMediaList]);

  async function handleRunSidebarAnalysis() {
    if (sidebarAnalysisBusy || !primaryObjectKey || !isPersisted) {
      setRightTab("ai_engine");
      setRequestedEngineTab({ tab: "analysis", nonce: Date.now() });
      return;
    }
    setSidebarAnalysisBusy(true);
    setRightTab("ai_engine");
    setRequestedEngineTab({ tab: "analysis", nonce: Date.now() });
    try {
      await videoAnalysisService.analyzeFromObjectKey(
        {
          object_key: primaryObjectKey,
          project_id: projectId,
          thumbnail_count: 6,
          scene_threshold: 27.0,
        },
        accessToken
      );
      setReloadNonce((n) => n + 1);
    } catch {
      setSidebarAnalysisBusy(false);
    }
  }

  async function handleQuickSrtExport() {
    if (!isPersisted || transcriptSegments.length === 0) return;
    try {
      const content = await aiEngineService.downloadSrt(
        projectId,
        captionStyle?.mode === "word-by-word" ? "word" : "sentence",
        accessToken
      );
      const blob = new Blob([content], { type: "application/x-subrip;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gencut_${projectId.slice(0, 8)}.srt`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setRightTab("ai_engine");
      setRequestedEngineTab({ tab: "captions", nonce: Date.now() });
    }
  }

  const selectedClip = doc.clips.find((c) => c.id === selectedClipId) ?? null;

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* TOP STUDIO MENU & WORKSPACE BAR (Single-Row CapCut / Premiere Pro Style) */}
      <header
        className="flex h-11 shrink-0 items-center justify-between gap-2 overflow-x-auto border-b px-3"
        style={{
          backgroundColor: "#14151C",
          borderColor: "var(--studio-border)",
        }}
      >
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href={ROUTES.app.projects}
            className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Projects
          </Link>
          <span className="h-4 w-px bg-slate-800" aria-hidden="true" />
          <BrandMark surface="dark" size={20} />

          <input
            aria-label="Project name"
            value={doc.settings.title}
            onChange={(e) =>
              applyDocChange(
                (prev) => ({
                  ...prev,
                  settings: { ...prev.settings, title: e.target.value },
                }),
                false
              )
            }
            className="h-7 w-32 rounded border border-transparent bg-transparent px-2 text-xs font-semibold text-white hover:border-slate-700 focus:border-cyan-400 focus:bg-[#0B0D14] focus:outline-none sm:w-44"
          />

          <Badge
            variant={saveState === "saved" ? "success" : saveState === "error" ? "danger" : "outline"}
            className="hidden border-slate-700/80 bg-[#0D0E14] font-mono text-[10px] md:inline-flex"
          >
            {studioLoading ? "Loading..." : saveNote}
          </Badge>
        </div>

        {/* Center Workspace Switcher (CapCut / DaVinci Style) */}
        <div className="hidden items-center gap-1 rounded-md border border-slate-800/90 bg-[#0D0E14] p-0.5 lg:flex">
          {(
            [
              { id: "inspector", label: "Edit & Inspector" },
              { id: "assistant", label: "AI Copilot" },
              { id: "ai_engine", label: "AI Pipeline" },
              { id: "history", label: "Versions" },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setRightTab(mode.id)}
              className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                rightTab === mode.id
                  ? "bg-gradient-to-r from-cyan-500 to-indigo-500 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Right Top Actions: Aspect Pill, Undo, Redo, Save, Preview, Export, Settings, Shortcuts */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            title="Sequence aspect ratio & resolution"
            className="hidden rounded border border-cyan-500/35 bg-cyan-500/10 px-2 py-1 font-mono text-[10px] font-semibold text-cyan-200 hover:border-cyan-400 xl:inline-flex"
          >
            {doc.settings.aspectRatio} • {doc.settings.resolution}
          </button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            className="h-8 px-2.5 text-xs text-slate-200 hover:bg-white/5 hover:text-white disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5" />
            Undo
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            className="h-8 px-2.5 text-xs text-slate-200 hover:bg-white/5 hover:text-white disabled:opacity-40"
          >
            <Redo2 className="h-3.5 w-3.5" />
            Redo
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              void persistTimeline(doc, {
                createRevision: true,
                label: `Manual save v${version + 1}`,
              })
            }
            className="h-8 border-slate-700 bg-white/5 px-2.5 text-xs text-slate-100 hover:bg-white/10"
          >
            <Save className="h-3.5 w-3.5" />
            Save
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsPlaying((p) => !p)}
            className="h-8 border-slate-700 bg-white/5 px-2.5 text-xs text-slate-100 hover:bg-white/10"
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            Preview
          </Button>
          <Button
            type="button"
            variant="gradient"
            size="sm"
            onClick={() => setShowExportModal(true)}
            className="h-7 bg-gradient-to-r from-cyan-500 to-indigo-500 px-3 text-xs font-semibold text-white shadow-sm hover:opacity-95"
          >
            <Download className="h-3.5 w-3.5" />
            Export
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowSettingsModal(true)}
            className="h-8 px-2.5 text-xs text-slate-200 hover:bg-white/5 hover:text-white"
          >
            <Settings className="h-3.5 w-3.5" />
            Settings
          </Button>
          <button
            type="button"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            onClick={() => setShowShortcutsModal(true)}
            className="rounded p-1.5 text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <HelpCircle className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {studioError ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs text-red-200">
          <span className="inline-flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
            {studioError}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex items-center gap-1 rounded border border-red-400/40 px-2 py-0.5 text-[11px] hover:bg-red-500/20"
            >
              <RefreshCw className="h-3 w-3" />
              Retry Load
            </button>
            <button
              type="button"
              onClick={() => setStudioError(null)}
              className="text-red-300 hover:text-white"
              aria-label="Dismiss studio error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* MAIN STUDIO WORKSPACE (Responsive CapCut / Premiere Pro 3-Pane Grid) */}
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[270px_1fr] lg:grid-cols-[320px_1fr_320px] lg:overflow-hidden">
        <LeftAssetBin
          projectMedia={projectMediaList}
          onUploadMedia={(item) => setExtraMedia((prev) => [item, ...prev])}
          onInsertCatalogItem={handleInsertCatalogItem}
          onInsertProjectMedia={handleInsertProjectMedia}
          projectId={projectId}
          defaultAspectRatio={project?.aspect_ratio ?? "16:9"}
          selectedClipTitle={doc.clips.find((c) => c.id === selectedClipId)?.title ?? null}
          onInsertBrollAsset={handleInsertBrollAsset}
          onReplaceSelectedWithBroll={handleReplaceSelectedWithBroll}
          scenes={scenes}
          transcriptSegments={transcriptSegments}
          captionStyle={captionStyle}
          audioKey={audioKey}
          waveformPeaks={waveformPeaks}
          analysisBusy={sidebarAnalysisBusy}
          latestRenderJob={exportRenderJob}
          onSeekTo={setPlayheadSec}
          onOpenAiAssistant={(prefillCmd) => {
            setRightTab("assistant");
            if (prefillCmd) {
              setPrefillBrainCommand({ text: prefillCmd, nonce: Date.now() });
            }
          }}
          onOpenCaptionEditor={(target) => {
            setRightTab("ai_engine");
            setRequestedEngineTab({ tab: target, nonce: Date.now() });
          }}
          onOpenSilenceTool={() => {
            setRightTab("ai_engine");
            setRequestedEngineTab({ tab: "silence", nonce: Date.now() });
          }}
          onRunVideoAnalysis={() => void handleRunSidebarAnalysis()}
          onLoadScenesToTimeline={(nextScenes) => {
            setConfirmDialog({
              title: "Load Scene Cuts onto V1",
              message: `Replace current Main footage (V1) with ${nextScenes.length} detected scene cut(s)? (Undo remains available.)`,
              confirmLabel: "Load Scenes",
              onConfirm: () => handleApplyScenesToTimeline(nextScenes),
            });
          }}
          onExportSrt={() => void handleQuickSrtExport()}
          onOpenExportModal={() => setShowExportModal(true)}
          onDownloadLatestRender={(jobId) => void handleDownloadRenderArtifact(jobId, "mp4")}
        />

        <ProgramMonitor
          settings={doc.settings}
          tracks={doc.tracks}
          clips={doc.clips}
          playheadSec={playheadSec}
          totalDurationSec={totalDurationSec}
          isPlaying={isPlaying}
          playbackSpeed={playbackSpeed}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          onSeek={setPlayheadSec}
          onChangeSpeed={setPlaybackSpeed}
          onChangePreviewResolution={(res: PreviewResolution) =>
            applyDocChange(
              (prev) => ({
                ...prev,
                settings: { ...prev.settings, previewQuality: res },
              }),
              false
            )
          }
          onChangeAspectRatio={(ratio) =>
            applyDocChange(
              (prev) => ({ ...prev, settings: { ...prev.settings, aspectRatio: ratio } }),
              true
            )
          }
          onChangeResolution={(res) =>
            applyDocChange(
              (prev) => ({ ...prev, settings: { ...prev.settings, resolution: res } }),
              true
            )
          }
          supports4k={supports4k}
          captionStyle={captionStyle}
        />

        <div className="min-h-[280px] md:col-span-2 lg:col-span-1 lg:min-h-0 flex flex-col">
          <RightInspectorPanel
            activeTab={rightTab}
            onTabChange={setRightTab}
            selectedClip={selectedClip}
            onUpdateClip={(clipId, updater, commitHistory = true) =>
              applyDocChange(
                (prev) => ({
                  ...prev,
                  clips: prev.clips.map((c) => (c.id === clipId ? updater(c) : c)),
                }),
                commitHistory
              )
            }
            onDeleteClip={handleDeleteClip}
            onProposeAssistantCommand={handleProposeAssistantCommand}
            pendingProposal={pendingProposal}
            onApplyProposal={handleApplyProposal}
            onDiscardProposal={() => setPendingProposal(null)}
            assistantHistory={assistantHistory}
            prefillBrainCommand={prefillBrainCommand}
            revisions={revisions}
            onRestoreRevision={(revId) => void handleRestoreRevision(revId)}
            restoringRevisionId={restoringRevisionId}
            projectId={projectId}
            isPersisted={isPersisted}
            primaryObjectKey={primaryObjectKey}
            playheadSec={playheadSec}
            settings={doc.settings}
            clips={doc.clips}
            requestedEngineTab={requestedEngineTab}
            captionStyle={captionStyle}
            onWaveformExtracted={setWaveformPeaks}
            onScenesExtracted={setScenes}
            onAudioExtracted={setAudioKey}
            onTranscriptUpdated={setTranscriptSegments}
            onApplySilenceRemoval={handleApplySilenceRemoval}
            onApplyCaptionsToTimeline={handleApplyCaptionsToTimeline}
            onApplyScenesToTimeline={handleApplyScenesToTimeline}
            onSeekTo={setPlayheadSec}
            onCaptionStyleChange={setCaptionStyle}
            onApplyBrainTimeline={handleApplyBrainTimeline}
            onOpenCaptionEditor={() => {
              setRightTab("ai_engine");
              setRequestedEngineTab({ tab: "captions", nonce: Date.now() });
            }}
            onRequestConfirm={setConfirmDialog}
          />
        </div>
      </div>

      {/* BOTTOM INTERACTIVE 8-TRACK TIMELINE */}
      <MultiTrackTimeline
        fps={doc.settings.fps}
        tracks={doc.tracks}
        clips={doc.clips}
        selectedClipId={selectedClipId}
        playheadSec={playheadSec}
        zoomPxPerSec={doc.zoomPxPerSec}
        waveformPeaks={waveformPeaks}
        scenes={scenes}
        onReorderClip={handleReorderClip}
        onSelectClip={(id) => {
          setSelectedClipId(id);
          if (id) setRightTab("inspector");
        }}
        onSeek={setPlayheadSec}
        onZoomChange={(pxPerSec) =>
          applyDocChange((prev) => ({ ...prev, zoomPxPerSec: pxPerSec }), false)
        }
        onToggleTrackVisibility={(trackId) =>
          applyDocChange(
            (prev) => ({
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id === trackId ? { ...t, visible: !t.visible } : t
              ),
            }),
            true
          )
        }
        onToggleTrackLock={(trackId) =>
          applyDocChange(
            (prev) => ({
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id === trackId ? { ...t, locked: !t.locked } : t
              ),
            }),
            true
          )
        }
        onToggleTrackMute={(trackId) =>
          applyDocChange(
            (prev) => ({
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id === trackId ? { ...t, muted: !t.muted } : t
              ),
            }),
            true
          )
        }
        onCommitClipTransform={handleCommitClipTransform}
        onSplitAtPlayhead={handleSplitAtPlayhead}
        onDeleteSelected={() => {
          if (selectedClipId) handleDeleteClip(selectedClipId);
        }}
      />

      {/* SETTINGS MODAL */}
      {showSettingsModal ? (
        <div
          role="dialog"
          aria-label="Sequence Settings"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#10121A] p-5 text-xs text-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Sequence Settings</h2>
              <button
                type="button"
                aria-label="Close settings"
                onClick={() => setShowSettingsModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="text-[11px] text-slate-400">Aspect Ratio</label>
                <select
                  value={doc.settings.aspectRatio}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, aspectRatio: e.target.value as AspectRatio },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                  <option value="4:5">4:5</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400">Resolution</label>
                <select
                  value={doc.settings.resolution}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        resolution: e.target.value as "720p" | "1080p" | "4K",
                      },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="720p">720p</option>
                  <option value="1080p">1080p</option>
                  <option value="4K">4K</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-400">Frame Rate</label>
                <select
                  value={doc.settings.fps}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, fps: Number(e.target.value) },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value={24}>24 FPS</option>
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                </select>
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
              <span>Enable background auto-save (every ~2s)</span>
              <input
                type="checkbox"
                checked={doc.settings.autoSaveEnabled}
                onChange={(e) =>
                  applyDocChange(
                    (prev) => ({
                      ...prev,
                      settings: { ...prev.settings, autoSaveEnabled: e.target.checked },
                    }),
                    false
                  )
                }
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <Link
                href={ROUTES.app.projectAnalysis(projectId)}
                className="font-mono text-[11px] text-[var(--brand-primary)] hover:underline"
              >
                Open Reference Intelligence →
              </Link>
              <Button size="sm" onClick={() => setShowSettingsModal(false)}>
                Done
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* EXPORT MODAL */}
      {showExportModal ? (
        <div
          role="dialog"
          aria-label="Export Render"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-800 bg-[#10121A] p-5 text-xs text-slate-200 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Export Master Video</h2>
              <button
                type="button"
                aria-label="Close export modal"
                onClick={() => setShowExportModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-3 font-mono text-[11px] space-y-1">
              <p>Sequence: {doc.settings.title}</p>
              <p>
                Output: {doc.settings.aspectRatio} • {doc.settings.resolution} @ {doc.settings.fps} FPS
              </p>
              <p>
                Clips: {doc.clips.length} across {doc.tracks.filter((t) => t.visible).length} active tracks
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">Format &amp; Quality</label>
                <select
                  aria-label="Export quality preset"
                  value={exportQualityPreset}
                  onChange={(e) => setExportQualityPreset(e.target.value as ExportQualityPreset)}
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="standard">MP4 H.264 — Standard Web</option>
                  <option value="high">MP4 H.264 — High Bitrate</option>
                  <option value="master">MP4 H.264 — Studio Master</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Subtitle Export</label>
                <select
                  aria-label="Subtitle export format"
                  value={subtitleExportMode}
                  onChange={(e) =>
                    setSubtitleExportMode(e.target.value as "both" | "srt" | "vtt" | "none")
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="both">SRT + VTT</option>
                  <option value="srt">SRT Only</option>
                  <option value="vtt">VTT Only</option>
                  <option value="none">None</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">Aspect</label>
                <select
                  aria-label="Export aspect ratio"
                  value={doc.settings.aspectRatio}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, aspectRatio: e.target.value as AspectRatio },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                  <option value="4:5">4:5</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-400">Resolution</label>
                <select
                  aria-label="Export resolution"
                  value={doc.settings.resolution}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: {
                        ...prev.settings,
                        resolution: e.target.value as "720p" | "1080p" | "4K",
                      },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value="720p">720p HD</option>
                  <option value="1080p">1080p FHD</option>
                  <option value="4K" disabled={!supports4k}>
                    {supports4k ? "4K UHD" : "4K (Needs 4K source)"}
                  </option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-slate-400">Frame Rate (FPS)</label>
                <select
                  aria-label="Export frame rate"
                  value={doc.settings.fps}
                  onChange={(e) =>
                    applyDocChange((prev) => ({
                      ...prev,
                      settings: { ...prev.settings, fps: Number(e.target.value) },
                    }))
                  }
                  className="mt-1 h-8 w-full rounded border border-slate-800 bg-[#0B0D14] px-2 text-xs text-white"
                >
                  <option value={24}>24 FPS (Cinema)</option>
                  <option value={30}>30 FPS (Standard)</option>
                  <option value={60}>60 FPS (Smooth)</option>
                </select>
              </div>
              <label className="mt-5 flex cursor-pointer items-center gap-1.5 rounded border border-slate-800 bg-[#0B0D14] px-2.5 text-[11px] text-slate-200">
                <input
                  type="checkbox"
                  checked={burnSubtitles}
                  onChange={(e) => setBurnSubtitles(e.target.checked)}
                  className="accent-[var(--brand-primary)]"
                />
                Burn Captions into MP4
              </label>
            </div>

            {exportRenderJob ? (
              <div className="space-y-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="truncate text-slate-300">{exportRenderJob.stage_message}</span>
                  <span className="text-[var(--brand-primary)]">{exportRenderJob.progress}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-[var(--brand-primary)] transition-all"
                    style={{ width: `${exportRenderJob.progress}%` }}
                  />
                </div>

                {(exportRenderJob.status === "queued" || exportRenderJob.status === "processing") ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCancelRender()}
                    className="h-7 w-full border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-200"
                  >
                    Cancel Active Render
                  </Button>
                ) : (exportRenderJob.status === "failed" || exportRenderJob.status === "cancelled") ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleRetryRender()}
                    className="h-7 w-full border-slate-700 bg-white/5 text-[11px] text-slate-200"
                  >
                    Retry Render Job
                  </Button>
                ) : null}

                {exportRenderJob.status === "completed" && exportRenderJob.output_key ? (
                  <div className="space-y-2 pt-2">
                    <video
                      controls
                      src={getMediaStreamUrl(exportRenderJob.output_key, accessToken)}
                      className="aspect-video w-full rounded bg-black"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void handleDownloadRenderArtifact(exportRenderJob.id, "mp4")}
                        className="h-7 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-200"
                      >
                        <Download className="h-3 w-3" />
                        Download MP4
                      </Button>
                      {exportRenderJob.srt_output_key ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownloadRenderArtifact(exportRenderJob.id, "srt")}
                          className="h-7 border-slate-700 bg-white/5 text-[10px] text-slate-200"
                        >
                          Download .SRT
                        </Button>
                      ) : null}
                      {exportRenderJob.vtt_output_key ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleDownloadRenderArtifact(exportRenderJob.id, "vtt")}
                          className="h-7 border-slate-700 bg-white/5 text-[10px] text-slate-200"
                        >
                          Download .VTT
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {renderHistory.length > 0 ? (
              <div className="max-h-24 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-[#0B0D14] p-2 text-[10px]">
                <p className="font-semibold uppercase text-slate-400">Project Render History</p>
                {renderHistory.slice(0, 4).map((rh) => (
                  <div key={rh.id} className="flex items-center justify-between font-mono text-slate-300">
                    <span>
                      {rh.id.slice(0, 6)} • {rh.aspect_ratio} {rh.resolution} ({rh.status})
                    </span>
                    <div className="flex items-center gap-2">
                      {rh.status === "completed" ? (
                        <button
                          type="button"
                          onClick={() => void handleDownloadRenderArtifact(rh.id, "mp4")}
                          className="text-indigo-300 hover:underline"
                        >
                          Download
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void handleDeleteRenderItem(rh.id)}
                        className="text-red-400 hover:underline"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {exportMessage ? (
              <div className="flex items-start gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{exportMessage}</span>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowExportModal(false)}
                className="border-slate-700 bg-transparent text-slate-300"
              >
                Close
              </Button>
              <Button
                type="button"
                variant="gradient"
                size="sm"
                disabled={isRenderActive}
                onClick={() => void handleQueueExport()}
              >
                <Download className="h-3.5 w-3.5" />
                {exportBusy
                  ? "Queueing..."
                  : exportRenderJob?.status === "queued" || exportRenderJob?.status === "processing"
                    ? "Render in Progress..."
                    : "Queue Export Job"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {/* KEYBOARD SHORTCUTS MODAL */}
      {showShortcutsModal ? (
        <div
          role="dialog"
          aria-label="Keyboard Shortcuts"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-slate-800 bg-[#10121A] p-5 text-xs text-slate-200 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">Studio Keyboard Shortcuts</h2>
              <button
                type="button"
                aria-label="Close shortcuts"
                onClick={() => setShowShortcutsModal(false)}
                className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-1.5 font-mono text-[11px]">
              {[
                ["Space", "Play / Pause preview"],
                ["← / → (Shift)", "Seek playhead ±0.5s (±2s)"],
                ["S", "Split selected clip at playhead"],
                ["Delete", "Delete selected clip (confirms)"],
                ["Ctrl / Cmd + Z", "Undo timeline edit"],
                ["Ctrl / Cmd + Shift + Z", "Redo timeline edit"],
                ["Ctrl / Cmd + S", "Save manual revision snapshot"],
                ["+ / -", "Zoom timeline in / out"],
              ].map(([key, desc]) => (
                <div key={key} className="flex items-center justify-between rounded bg-[#0B0D14] px-2.5 py-1.5">
                  <span className="text-slate-300">{desc}</span>
                  <kbd className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                    {key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}

      {/* DESTRUCTIVE ACTION CONFIRMATION MODAL */}
      {confirmDialog ? (
        <div
          role="dialog"
          aria-label="Confirm Action"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-amber-500/40 bg-[#10121A] p-5 text-xs text-slate-200 shadow-2xl space-y-4">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-white">{confirmDialog.title}</h2>
                <p className="text-slate-300 leading-relaxed">{confirmDialog.message}</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setConfirmDialog(null)}
                className="border-slate-700 bg-transparent text-slate-300"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                variant="gradient"
                onClick={() => {
                  const fn = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  fn();
                }}
              >
                {confirmDialog.confirmLabel}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
