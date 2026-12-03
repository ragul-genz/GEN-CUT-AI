"use client";

import * as React from "react";
import {
  Activity,
  AudioWaveform,
  Captions,
  Download,
  Film,
  Layers,
  Music,
  Plus,
  Scissors,
  Search,
  Sparkles,
  UploadCloud,
  Volume2,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { validateVideoFile } from "@/lib/media/video-validator";
import type { SceneItem } from "@/services/ai-engine.service";
import type { Step9eRenderJobStatus } from "@/services/render-engine.service";
import type { Step9cCaptionStyle, Step9cSegment } from "@/services/speech-captions.service";
import { getMediaStreamUrl } from "@/services/timeline.service";
import { uploadsService } from "@/services/uploads.service";
import { cn } from "@/lib/utils";
import { STUDIO_ASSET_CATALOG } from "../timeline-utils";
import type { LeftSidebarCategory, LibraryCatalogItem } from "../types";
import type { BrollAssetItem } from "@/services/broll.service";
import { BrollLibraryPanel } from "@/features/assets/components/broll-library-panel";
import { desktopBridge, isTauriDesktop } from "@/lib/desktop/tauri-bridge";

const SIDEBAR_ITEMS: Array<{
  id: LeftSidebarCategory;
  label: string;
  ariaLabel?: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "media", label: "Media Library", icon: Film },
  { id: "broll", label: "B-Roll", icon: Layers },
  { id: "ai_assistant", label: "AI Assistant", ariaLabel: "Sidebar AI Hub", icon: Sparkles },
  { id: "captions", label: "Captions", icon: Captions },
  { id: "scenes", label: "Scenes", icon: Scissors },
  { id: "audio", label: "Audio", icon: Music },
  { id: "effects", label: "Effects", icon: Wand2 },
  { id: "transitions", label: "Transitions", icon: Layers },
  { id: "export", label: "Export", ariaLabel: "Sidebar Export Hub", icon: Download },
];

export interface ProjectMediaItem {
  filename: string;
  objectKey?: string;
  durationSec: number;
  width?: number;
  height?: number;
}

interface LeftAssetBinProps {
  projectMedia: ProjectMediaItem[];
  onUploadMedia?: (item: ProjectMediaItem) => void;
  onInsertCatalogItem: (item: LibraryCatalogItem) => void;
  onInsertProjectMedia: (media: ProjectMediaItem) => void;
  // Step 9F live studio integration
  scenes?: SceneItem[];
  transcriptSegments?: Step9cSegment[];
  captionStyle?: Partial<Step9cCaptionStyle>;
  audioKey?: string | null;
  waveformPeaks?: number[];
  analysisBusy?: boolean;
  latestRenderJob?: Step9eRenderJobStatus | null;
  onSeekTo?: (sec: number) => void;
  onOpenAiAssistant?: (prefillCmd?: string) => void;
  onOpenCaptionEditor?: (target: "transcript" | "captions") => void;
  onOpenSilenceTool?: () => void;
  onRunVideoAnalysis?: () => void;
  onLoadScenesToTimeline?: (scenes: SceneItem[]) => void;
  onExportSrt?: () => void;
  onOpenExportModal?: () => void;
  onDownloadLatestRender?: (jobId: string) => void;
  projectId?: string;
  defaultAspectRatio?: string;
  selectedClipTitle?: string | null;
  onInsertBrollAsset?: (asset: BrollAssetItem, suggestedDurationSec?: number) => void;
  onReplaceSelectedWithBroll?: (asset: BrollAssetItem) => void;
}

export function LeftAssetBin({
  projectMedia,
  onUploadMedia,
  onInsertCatalogItem,
  onInsertProjectMedia,
  scenes = [],
  transcriptSegments = [],
  captionStyle,
  audioKey = null,
  waveformPeaks = [],
  analysisBusy = false,
  latestRenderJob = null,
  onSeekTo,
  onOpenAiAssistant,
  onOpenCaptionEditor,
  onOpenSilenceTool,
  onRunVideoAnalysis,
  onLoadScenesToTimeline,
  onExportSrt,
  onOpenExportModal,
  onDownloadLatestRender,
  projectId,
  defaultAspectRatio = "16:9",
  selectedClipTitle = null,
  onInsertBrollAsset,
  onReplaceSelectedWithBroll,
}: LeftAssetBinProps) {
  const { accessToken } = useAuth();
  const [category, setCategory] = React.useState<LeftSidebarCategory>("media");
  const [mediaSubFilter, setMediaSubFilter] = React.useState<"all" | "uploads" | "broll" | "text" | "ai_assets">("all");
  const [search, setSearch] = React.useState("");
  const [uploading, setUploading] = React.useState(false);
  const [uploadErr, setUploadErr] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const q = search.trim().toLowerCase();

  const filteredMedia = projectMedia.filter(
    (item) => !q || item.filename.toLowerCase().includes(q)
  );

  const mediaSupplementalCatalog = STUDIO_ASSET_CATALOG.filter((item) => {
    const isMediaGroup =
      item.category === "broll" || item.category === "text" || item.category === "ai_assets";
    if (!isMediaGroup) return false;
    if (mediaSubFilter === "uploads") return false;
    if (mediaSubFilter !== "all" && item.category !== mediaSubFilter) return false;
    return !q || item.title.toLowerCase().includes(q);
  });

  const audioCatalog = STUDIO_ASSET_CATALOG.filter(
    (item) =>
      (item.category === "music" || item.category === "sfx") &&
      (!q || item.title.toLowerCase().includes(q))
  );

  const filteredCatalog = STUDIO_ASSET_CATALOG.filter(
    (item) => item.category === category && (!q || item.title.toLowerCase().includes(q))
  );

  async function handleFileUpload(file: File | undefined) {
    if (!file) return;
    setUploadErr(null);
    const err = validateVideoFile(file);
    if (err) {
      setUploadErr(err);
      return;
    }
    setUploading(true);
    try {
      const uploaded = await uploadsService.uploadMediaFile({
        file,
        kind: "raw",
        token: accessToken,
      });
      const item: ProjectMediaItem = {
        filename: uploaded.filename,
        objectKey: uploaded.object_key,
        durationSec: Math.max(1.5, uploaded.metadata?.duration_seconds || 4),
        width: uploaded.metadata?.width,
        height: uploaded.metadata?.height,
      };
      onUploadMedia?.(item);
      onInsertProjectMedia(item);
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function handleNativeDesktopImport() {
    setUploadErr(null);
    setUploading(true);
    try {
      const selected = await desktopBridge.pickMediaFiles("video", true);
      for (const filePath of selected) {
        const filename = filePath.split(/[/\\]/).pop() ?? filePath;
        const probed = await desktopBridge.probeLocalMedia(filePath).catch(() => null);
        const item: ProjectMediaItem = {
          filename,
          objectKey: filePath,
          durationSec: Math.max(1.5, probed?.duration_seconds ?? 5),
          width: probed?.width,
          height: probed?.height,
        };
        onUploadMedia?.(item);
        onInsertProjectMedia(item);
      }
    } catch (e) {
      setUploadErr(e instanceof Error ? e.message : "Local media import failed.");
    } finally {
      setUploading(false);
    }
  }

  function handleSelectCategory(next: LeftSidebarCategory) {
    setCategory(next);
    if (next === "ai_assistant") {
      onOpenAiAssistant?.();
    } else if (next === "export") {
      onOpenExportModal?.();
    }
  }

  const activeLabel = SIDEBAR_ITEMS.find((i) => i.id === category)?.label ?? "Media Library";

  return (
    <aside
      className="flex min-h-[250px] border-b md:min-h-0 md:border-b-0 md:border-r"
      style={{
        backgroundColor: "var(--studio-panel)",
        borderColor: "var(--studio-border)",
      }}
    >
      {/* Category Rail */}
      <nav
        aria-label="Asset categories"
        className="flex w-[84px] shrink-0 flex-col gap-0.5 overflow-y-auto border-r p-1.5"
        style={{ borderColor: "var(--studio-border)" }}
      >
        {SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = category === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.ariaLabel}
              onClick={() => handleSelectCategory(item.id)}
              className={cn(
                "flex flex-col items-center gap-1 rounded-md px-1 py-2 text-center text-[10px] font-medium transition-colors",
                active
                  ? "bg-[var(--brand-primary)]/20 text-white"
                  : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="leading-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Contextual Sidebar Browser */}
      <div className="flex min-w-0 flex-1 flex-col p-2.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
            {activeLabel}
          </span>
          {category === "media" ? (
            <>
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  if (isTauriDesktop()) {
                    void handleNativeDesktopImport();
                  } else {
                    fileInputRef.current?.click();
                  }
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-white/5 px-2 py-1 text-[10px] font-medium text-slate-200 hover:bg-white/10 disabled:opacity-50"
              >
                <UploadCloud className="h-3 w-3" />
                {uploading ? "Uploading" : "Import"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  void handleFileUpload(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          ) : null}
        </div>

        {(category === "media" || category === "audio" || category === "effects" || category === "transitions") ? (
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2 top-2 h-3.5 w-3.5 text-slate-500" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter items..."
              className="h-7 w-full rounded border border-slate-800 bg-[#0B0D14] pl-7 pr-2 text-xs text-slate-200 placeholder:text-slate-500 focus:border-[var(--brand-primary)] focus:outline-none"
            />
          </div>
        ) : null}

        {category === "media" ? (
          <div className="mb-2 flex flex-wrap gap-1 text-[9px]">
            {(
              [
                { id: "all", label: "All" },
                { id: "uploads", label: "Uploads" },
                { id: "broll", label: "B-roll" },
                { id: "text", label: "Text" },
                { id: "ai_assets", label: "AI Assets" },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setMediaSubFilter(chip.id)}
                className={cn(
                  "rounded px-1.5 py-0.5 font-medium transition-colors",
                  mediaSubFilter === chip.id
                    ? "bg-[var(--brand-primary)] text-white"
                    : "bg-[#151824] text-slate-400 hover:text-white"
                )}
              >
                {chip.label}
              </button>
            ))}
          </div>
        ) : null}

        {uploadErr ? (
          <p className="mb-2 rounded border border-red-500/40 bg-red-500/10 p-2 text-[10px] text-red-300">
            {uploadErr}
          </p>
        ) : null}

        <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {/* 1. MEDIA LIBRARY */}
          {category === "media" ? (
            <>
              {(mediaSubFilter === "all" || mediaSubFilter === "uploads") && (
                filteredMedia.length > 0 ? (
                  <div className="grid grid-cols-2 gap-1.5">
                    {filteredMedia.map((media, idx) => (
                      <div
                        key={`${media.filename}-${idx}`}
                        className="group relative flex flex-col justify-between overflow-hidden rounded-md border border-slate-800/90 bg-[#1B1D27] transition-colors hover:border-[var(--brand-primary)]"
                      >
                        <div className="relative flex aspect-video w-full items-center justify-center bg-[#0C0D12]">
                          <Film className="h-5 w-5 text-slate-600" />
                          <span className="absolute right-1 bottom-1 rounded bg-black/75 px-1 py-0.5 font-mono text-[9px] text-slate-200">
                            {media.durationSec.toFixed(1)}s
                          </span>
                          <button
                            type="button"
                            aria-label={`Insert ${media.filename} to timeline`}
                            onClick={() => onInsertProjectMedia(media)}
                            className="absolute top-1 right-1 rounded bg-[var(--brand-primary)] p-1 text-white opacity-90 shadow hover:opacity-100"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="p-1.5">
                          <p className="truncate font-mono text-[10px] font-medium text-slate-100">
                            {media.filename}
                          </p>
                          <p className="font-mono text-[9px] text-slate-400">
                            {media.width ? `${media.width}×${media.height}` : "Media clip"}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-md border border-dashed border-slate-800 p-4 text-center text-[11px] text-slate-500">
                    No project clips yet. Click Import above.
                  </div>
                )
              )}

              {mediaSupplementalCatalog.length > 0 ? (
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  {mediaSupplementalCatalog.map((item) => {
                    const accentBg =
                      item.category === "broll"
                        ? "from-cyan-950/80 to-slate-900 border-cyan-500/30"
                        : item.category === "text"
                        ? "from-amber-950/80 to-slate-900 border-amber-500/30"
                        : "from-violet-950/80 to-slate-900 border-violet-500/30";
                    return (
                      <div
                        key={item.id}
                        className={`group relative flex flex-col justify-between overflow-hidden rounded-md border bg-gradient-to-br p-2 transition-colors hover:border-white/50 ${accentBg}`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="rounded bg-black/40 px-1 py-0.5 font-mono text-[8px] uppercase text-slate-200">
                            {item.category}
                          </span>
                          <button
                            type="button"
                            aria-label={`Insert ${item.title} to timeline`}
                            onClick={() => onInsertCatalogItem(item)}
                            className="rounded bg-white/15 p-1 text-white hover:bg-cyan-500"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                        <div className="mt-2">
                          <p className="truncate text-[10px] font-semibold text-white">
                            {item.title}
                          </p>
                          <p className="truncate font-mono text-[9px] text-slate-300">
                            {item.durationSec}s • {item.subtitle}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </>
          ) : null}

          {/* 1B. CURATED + AI CONTEXTUAL B-ROLL */}
          {category === "broll" ? (
            <BrollLibraryPanel
              compact
              projectId={projectId}
              defaultAspectRatio={defaultAspectRatio}
              selectedClipTitle={selectedClipTitle}
              onInsertClip={onInsertBrollAsset}
              onReplaceSelectedClip={onReplaceSelectedWithBroll}
            />
          ) : null}

          {/* 2. AI ASSISTANT HUB */}
          {category === "ai_assistant" ? (
            <div className="space-y-2 text-[11px]">
              <div className="rounded-md border border-slate-800 bg-[#151824] p-2.5 text-slate-300">
                Local Ollama (Qwen2.5 &amp; Qwen3-VL) generates timestamped highlights, 9:16 shorts, and timeline edits with preview + undo.
              </div>
              <p className="text-[10px] font-semibold uppercase text-slate-400">Quick Prompts</p>
              {[
                "Remove silence.",
                "Find best highlights.",
                "Create a 30-second short.",
                "Match the reference style.",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onOpenAiAssistant?.(prompt)}
                  className="flex w-full items-center justify-between rounded-md border border-slate-800 bg-[#0B0D14] px-2.5 py-2 text-left text-[11px] text-slate-200 hover:border-[var(--brand-primary)]"
                >
                  <span>{prompt}</span>
                  <Sparkles className="h-3 w-3 shrink-0 text-indigo-400" />
                </button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="gradient"
                className="w-full text-[11px]"
                onClick={() => onOpenAiAssistant?.()}
              >
                Focus AI Editing Brain
              </Button>
            </div>
          ) : null}

          {/* 3. CAPTIONS HUB */}
          {category === "captions" ? (
            <div className="space-y-2 text-[11px]">
              <div className="rounded-md border border-slate-800 bg-[#151824] p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Transcript &amp; Style</span>
                  <span className="font-mono text-[10px] text-indigo-300">
                    {captionStyle?.preset ?? "Modern"}
                  </span>
                </div>
                <p className="font-mono text-[10px] text-slate-400">
                  {transcriptSegments.length} synced cue(s) •{" "}
                  {captionStyle?.position ?? "bottom"} • {captionStyle?.animation ?? "fade"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="gradient"
                  className="h-7 text-[10px]"
                  onClick={() => onOpenCaptionEditor?.("transcript")}
                >
                  Speech &amp; STT
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 border-slate-700 bg-white/5 text-[10px] text-slate-200"
                  onClick={() => onOpenCaptionEditor?.("captions")}
                >
                  Style Captions
                </Button>
              </div>
              {onExportSrt ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={transcriptSegments.length === 0}
                  onClick={onExportSrt}
                  className="h-7 w-full border-slate-700 bg-white/5 text-[10px] text-slate-200"
                >
                  <Download className="h-3 w-3" />
                  Export .SRT Subtitles
                </Button>
              ) : null}
              {filteredCatalog.map((item) => (
                <CatalogRow key={item.id} item={item} onInsert={onInsertCatalogItem} />
              ))}
            </div>
          ) : null}

          {/* 4. SCENES (PySceneDetect Step 9B) */}
          {category === "scenes" ? (
            <div className="space-y-2 text-[11px]">
              <Button
                type="button"
                size="sm"
                variant="gradient"
                disabled={analysisBusy}
                onClick={() => onRunVideoAnalysis?.()}
                className="h-7 w-full text-[10px]"
              >
                <Activity className="h-3 w-3" />
                {analysisBusy ? "Analysis Running..." : "Run Video Analysis"}
              </Button>
              {scenes.length > 0 ? (
                <>
                  <div className="space-y-1.5">
                    {scenes.map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center gap-2 rounded-md border border-slate-800 bg-[#151824] p-1.5"
                      >
                        {sc.thumbnail_key ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={getMediaStreamUrl(sc.thumbnail_key, accessToken)}
                            alt={`Scene ${sc.index}`}
                            className="h-9 w-14 shrink-0 rounded object-cover"
                          />
                        ) : (
                          <div className="flex h-9 w-14 shrink-0 items-center justify-center rounded bg-[#0B0D14]">
                            <Film className="h-3.5 w-3.5 text-slate-500" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold text-white">Scene {sc.index}</p>
                          <p className="font-mono text-[9px] text-slate-400">
                            {sc.start_sec}s – {sc.end_sec}s
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onSeekTo?.(sc.start_sec)}
                          className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-indigo-300 hover:bg-white/10"
                        >
                          Seek
                        </button>
                      </div>
                    ))}
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => onLoadScenesToTimeline?.(scenes)}
                    className="h-7 w-full border-slate-700 bg-white/5 text-[10px] text-slate-200"
                  >
                    <Scissors className="h-3 w-3" />
                    Load Scenes onto V1
                  </Button>
                </>
              ) : (
                <div className="rounded-md border border-dashed border-slate-800 p-3 text-center text-[10px] text-slate-400">
                  No PySceneDetect cuts yet. Run Video Analysis to populate scene markers.
                </div>
              )}
            </div>
          ) : null}

          {/* 5. AUDIO (Extracted Stem + Silero VAD + Music & SFX) */}
          {category === "audio" ? (
            <div className="space-y-2 text-[11px]">
              {audioKey ? (
                <div className="space-y-1 rounded-md border border-slate-800 bg-[#151824] p-2">
                  <p className="flex items-center gap-1 text-[10px] font-semibold text-emerald-300">
                    <Volume2 className="h-3 w-3" />
                    Extracted 16kHz Audio
                  </p>
                  <audio
                    controls
                    src={getMediaStreamUrl(audioKey, accessToken)}
                    className="h-7 w-full"
                  />
                </div>
              ) : null}

              {waveformPeaks.length > 0 ? (
                <div className="flex items-center justify-between rounded-md border border-slate-800 bg-[#151824] px-2 py-1.5 text-[10px] text-slate-300">
                  <span className="inline-flex items-center gap-1">
                    <AudioWaveform className="h-3 w-3 text-emerald-400" />
                    {waveformPeaks.length} waveform peaks
                  </span>
                </div>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onOpenSilenceTool?.()}
                className="h-7 w-full border-slate-700 bg-white/5 text-[10px] text-slate-200"
              >
                Open Silero VAD &amp; Silence Cut
              </Button>

              {audioCatalog.map((item) => (
                <CatalogRow key={item.id} item={item} onInsert={onInsertCatalogItem} />
              ))}
            </div>
          ) : null}

          {/* 6 & 7. EFFECTS / TRANSITIONS */}
          {(category === "effects" || category === "transitions") ? (
            filteredCatalog.map((item) => (
              <CatalogRow key={item.id} item={item} onInsert={onInsertCatalogItem} />
            ))
          ) : null}

          {/* 8. EXPORT SUMMARY */}
          {category === "export" ? (
            <div className="space-y-2 text-[11px]">
              {latestRenderJob ? (
                <div className="space-y-1.5 rounded-md border border-slate-800 bg-[#151824] p-2.5">
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="text-slate-300">
                      {latestRenderJob.aspect_ratio} {latestRenderJob.resolution}
                    </span>
                    <span className="text-indigo-300">{latestRenderJob.status}</span>
                  </div>
                  <p className="text-[10px] text-slate-400">{latestRenderJob.stage_message}</p>
                  {latestRenderJob.status === "completed" && onDownloadLatestRender ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onDownloadLatestRender(latestRenderJob.id)}
                      className="h-7 w-full border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-200"
                    >
                      <Download className="h-3 w-3" />
                      Download Latest MP4
                    </Button>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-md border border-dashed border-slate-800 p-3 text-center text-[10px] text-slate-400">
                  No MP4 exports rendered for this project yet.
                </div>
              )}
              <Button
                type="button"
                size="sm"
                variant="gradient"
                className="w-full text-[11px]"
                onClick={() => onOpenExportModal?.()}
              >
                <Download className="h-3 w-3" />
                Configure &amp; Export MP4
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function CatalogRow({
  item,
  onInsert,
}: {
  item: LibraryCatalogItem;
  onInsert: (item: LibraryCatalogItem) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-slate-800 bg-[#151824] p-2 text-xs">
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-100">{item.title}</p>
        <p className="truncate text-[10px] text-slate-400">{item.subtitle}</p>
      </div>
      <button
        type="button"
        aria-label={`Add ${item.title}`}
        onClick={() => onInsert(item)}
        className="shrink-0 rounded bg-[var(--brand-primary)]/20 p-1 text-indigo-300 hover:bg-[var(--brand-primary)] hover:text-white"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
