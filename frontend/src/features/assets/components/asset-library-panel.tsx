"use client";

import * as React from "react";
import Link from "next/link";
import { Film, LayoutGrid, List, Music, Pause, Play, SlidersHorizontal, Trash2, UploadCloud, X } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { ROUTES } from "@/lib/constants/routes";
import type { MediaAssetItem } from "@/lib/data/workspace-data";
import {
  MultipartUploadController,
  type MultipartProgressEvent,
} from "@/lib/media/multipart-uploader";
import { formatDuration, formatFileSize } from "@/lib/media/video-validator";
import { uploadsService } from "@/services/uploads.service";
import { BrollLibraryPanel } from "./broll-library-panel";

type AssetFilter = "all" | MediaAssetItem["type"];

export function AssetLibraryPanel() {
  const { accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [libraryTab, setLibraryTab] = React.useState<"media" | "broll">("media");
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<AssetFilter>("all");
  const [viewMode, setViewMode] = React.useState<"grid" | "list">("grid");
  const [assets, setAssets] = React.useState<MediaAssetItem[]>([]);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<MultipartProgressEvent | null>(null);
  const uploadControllerRef = React.useRef<MultipartUploadController | null>(null);
  const [deletingKey, setDeletingKey] = React.useState<string | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);

  const syncKey = isRealSession && accessToken ? `${accessToken}:${refreshTick}` : null;
  const refreshing = Boolean(syncKey && loadedKey !== syncKey);

  React.useEffect(() => {
    if (!isRealSession || !accessToken || !syncKey) return;
    let active = true;
    uploadsService
      .listMedia(accessToken)
      .then((res) => {
        if (!active) return;
        const collected: MediaAssetItem[] = res.items.map((item) => {
          const w = item.metadata?.width ?? 0;
          const h = item.metadata?.height ?? 0;
          const assoc = item.project_title
            ? item.kind === "reference"
              ? `${item.project_title} (Reference)`
              : item.project_title
            : "Unassigned upload";
          return {
            id: item.object_key,
            name: item.filename,
            type: item.kind === "reference" ? "reference" : "video",
            resolution: w && h ? `${w}x${h}` : "Probed",
            codec: item.metadata?.codec ?? "H.264",
            duration: formatDuration(item.metadata?.duration_seconds ?? 0),
            size: formatFileSize(item.bytes_written),
            uploadedAt: assoc,
          };
        });
        setAssets(collected);
        setLoadedKey(syncKey);
      })
      .catch(() => {
        if (active) setLoadedKey(syncKey);
      });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken, syncKey]);

  const displayedAssets = isRealSession ? assets : [];

  const filterFn = React.useCallback(
    (asset: MediaAssetItem) => {
      const typeOk = filter === "all" || asset.type === filter;
      const queryOk =
        !query.trim() ||
        asset.name.toLowerCase().includes(query.toLowerCase()) ||
        asset.codec.toLowerCase().includes(query.toLowerCase()) ||
        asset.uploadedAt.toLowerCase().includes(query.toLowerCase());
      return typeOk && queryOk;
    },
    [query, filter]
  );

  const pagination = useFilteredPagination({
    items: displayedAssets,
    pageSize: 8,
    filterFn,
  });

  async function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploadError(null);

    if (!isRealSession) {
      setUploadError("Sign in to upload and probe real video assets.");
      return;
    }

    setUploading(true);
    setUploadProgress(null);
    try {
      if (file.size > 16 * 1024 * 1024) {
        const controller = new MultipartUploadController({
          file,
          kind: "raw",
          token: accessToken,
          concurrency: 3,
          onProgress: (ev) => setUploadProgress(ev),
        });
        uploadControllerRef.current = controller;
        const res = await controller.start();
        const nextAsset: MediaAssetItem = {
          id: res.object_key,
          name: res.filename,
          type: "video",
          resolution: res.metadata ? `${res.metadata.width}x${res.metadata.height}` : "Processing",
          codec: res.metadata?.codec ?? file.type,
          duration: formatDuration(res.metadata?.duration_seconds ?? 0),
          size: formatFileSize(res.file_size_bytes),
          uploadedAt: "Uploaded just now",
        };
        setAssets((prev) => [nextAsset, ...prev]);
        pagination.resetPage();
      } else {
        const res = await uploadsService.uploadMediaFile({
          file,
          kind: "raw",
          token: accessToken,
        });
        const nextAsset: MediaAssetItem = {
          id: res.object_key,
          name: res.filename,
          type: "video",
          resolution: res.metadata ? `${res.metadata.width}x${res.metadata.height}` : "Probed",
          codec: res.metadata?.codec ?? res.content_type,
          duration: formatDuration(res.metadata?.duration_seconds ?? 0),
          size: formatFileSize(res.bytes_written),
          uploadedAt: "Uploaded just now",
        };
        setAssets((prev) => [nextAsset, ...prev]);
        pagination.resetPage();
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      uploadControllerRef.current = null;
      setUploadProgress(null);
      setUploading(false);
    }
  }

  async function handleDeleteAsset(objectKey: string) {
    if (!isRealSession || !objectKey.startsWith("uploads/")) return;
    setUploadError(null);
    setDeletingKey(objectKey);
    try {
      const res = await uploadsService.deleteMedia(objectKey, accessToken);
      if (res.deleted) {
        setAssets((prev) => prev.filter((item) => item.id !== objectKey));
      } else {
        setUploadError("File could not be deleted or was already removed.");
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setDeletingKey(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Media Library</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage ingested RAW clips, reference videos, and FFprobe-verified media assets.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#0B0D14] p-0.5">
            <button
              type="button"
              aria-label="Grid view"
              onClick={() => setViewMode("grid")}
              className={`rounded-md p-1.5 ${viewMode === "grid" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"}`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="List view"
              onClick={() => setViewMode("list")}
              className={`rounded-md p-1.5 ${viewMode === "list" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-white"}`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]">
            <UploadCloud className="h-4 w-4" />
            {uploading ? "Uploading & Probing..." : "Upload Video"}
            <input
              type="file"
              accept="video/*"
              disabled={uploading}
              onChange={(e) => void handleFileSelected(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {uploadError ? (
        <div className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {uploadError}
        </div>
      ) : null}

      {uploadProgress ? (
        <div className="space-y-2 rounded-xl border border-indigo-500/35 bg-[#0B0D14] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-slate-200">
              Multipart Upload ({uploadProgress.state}) — {uploadProgress.percent}% •{" "}
              {uploadProgress.completedParts}/{uploadProgress.totalParts} chunks (16 MB)
            </span>
            <div className="flex items-center gap-1.5">
              {uploadProgress.state === "paused" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => uploadControllerRef.current?.resume()}
                  className="h-7 px-2 text-[11px]"
                >
                  <Play className="mr-1 h-3 w-3" />
                  Resume
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => uploadControllerRef.current?.pause()}
                  className="h-7 px-2 text-[11px]"
                >
                  <Pause className="mr-1 h-3 w-3" />
                  Pause
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void uploadControllerRef.current?.cancel()}
                className="h-7 px-2 text-[11px] text-red-300 hover:bg-red-500/10"
              >
                <X className="mr-1 h-3 w-3" />
                Cancel
              </Button>
            </div>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full bg-[var(--brand-primary)] transition-all"
              style={{ width: `${uploadProgress.percent}%` }}
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
        <button
          type="button"
          onClick={() => setLibraryTab("media")}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            libraryTab === "media"
              ? "bg-[var(--brand-primary)] text-white"
              : "bg-[#0B0D14] text-slate-400 hover:text-white"
          }`}
        >
          My Media &amp; Uploads
        </button>
        <button
          type="button"
          onClick={() => setLibraryTab("broll")}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            libraryTab === "broll"
              ? "bg-[var(--brand-primary)] text-white"
              : "bg-[#0B0D14] text-slate-400 hover:text-white"
          }`}
        >
          B-Roll Library &amp; AI Match
        </button>
      </div>

      {libraryTab === "broll" ? (
        <BrollLibraryPanel />
      ) : (
        <>
      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search clips, codecs, or project names..."
        filterValue={filter}
        onFilterChange={(val) => {
          setFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All Assets" },
          { value: "video", label: "Video" },
          { value: "audio", label: "Audio" },
          { value: "reference", label: "References" },
        ]}
        isRefreshing={refreshing}
        onRefresh={() => setRefreshTick((t) => t + 1)}
      />

      {refreshing ? (
        <LoadingState label="Syncing media bin..." />
      ) : pagination.totalItems === 0 ? (
        <EmptyState
          icon={Film}
          title={
            !isRealSession
              ? "Sign in to access your media bin"
              : displayedAssets.length === 0
                ? "No uploaded media yet"
                : "No assets match your search"
          }
          description={
            !isRealSession
              ? "Sign in to upload, probe, preview, and manage your project footage."
              : displayedAssets.length === 0
                ? "Upload raw footage here or start a New AI Project to probe and store video assets."
                : "Reset your search filters to view your media library."
          }
          action={
            displayedAssets.length === 0 ? (
              <Button asChild variant="gradient" size="sm">
                <Link href={ROUTES.app.newProject}>Start New AI Project</Link>
              </Button>
            ) : (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setQuery("");
                  setFilter("all");
                }}
              >
                Reset Filters
              </Button>
            )
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              Workspace Media Bin ({pagination.totalItems})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {viewMode === "grid" ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {pagination.paginatedItems.map((asset) => {
                  const mediaUrl =
                    isRealSession && asset.id.startsWith("uploads/")
                      ? uploadsService.getMediaFileUrl(asset.id, accessToken)
                      : null;
                  return (
                    <div
                      key={asset.id}
                      className="overflow-hidden rounded-xl border border-slate-800 bg-[#0B0D14]"
                    >
                      <div className="relative aspect-video bg-black">
                        {mediaUrl ? (
                          <video
                            src={mediaUrl}
                            muted
                            playsInline
                            preload="metadata"
                            onMouseEnter={(e) => {
                              void e.currentTarget.play().catch(() => {});
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.pause();
                              e.currentTarget.currentTime = 0;
                            }}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full items-center justify-center text-slate-600">
                            <Film className="h-6 w-6" />
                          </div>
                        )}
                        <span className="absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                          {asset.duration}
                        </span>
                      </div>

                      <div className="space-y-2 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-mono text-xs font-semibold text-white">
                              {asset.name}
                            </p>
                            <p className="truncate text-[11px] text-slate-400">
                              {asset.resolution} • {asset.codec} • {asset.size}
                            </p>
                          </div>
                          {isRealSession && asset.id.startsWith("uploads/") ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${asset.name}`}
                              disabled={deletingKey === asset.id}
                              onClick={() => void handleDeleteAsset(asset.id)}
                              className="h-7 shrink-0 px-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span className="truncate">{asset.uploadedAt}</span>
                          <Badge variant="outline" className="capitalize">
                            {asset.type}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {pagination.paginatedItems.map((asset) => {
                  const Icon =
                    asset.type === "audio"
                      ? Music
                      : asset.type === "reference"
                        ? SlidersHorizontal
                        : Film;
                  return (
                    <div
                      key={asset.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[#818cf8]">
                          <Icon className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="font-mono text-xs font-semibold">{asset.name}</p>
                          <p className="text-xs text-[var(--muted-foreground)]">
                            {asset.resolution} • {asset.codec}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-4">
                        <div className="text-right font-mono text-xs text-[var(--muted-foreground)]">
                          <p>
                            {asset.duration} • {asset.size}
                          </p>
                          <p className="text-[10px]">{asset.uploadedAt}</p>
                        </div>
                        <Badge variant="outline" className="capitalize">
                          {asset.type}
                        </Badge>
                        {isRealSession && asset.id.startsWith("uploads/") ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Delete ${asset.name}`}
                            disabled={deletingKey === asset.id}
                            onClick={() => void handleDeleteAsset(asset.id)}
                            className="h-7 px-2 text-slate-400 hover:bg-red-500/10 hover:text-red-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <PaginationBar
              page={pagination.page}
              totalPages={pagination.totalPages}
              totalItems={pagination.totalItems}
              startItem={pagination.startItem}
              endItem={pagination.endItem}
              onPageChange={pagination.setPage}
            />
          </CardContent>
        </Card>
      )}
        </>
      )}
    </div>
  );
}
