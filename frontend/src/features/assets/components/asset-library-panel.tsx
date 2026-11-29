"use client";

import * as React from "react";
import { Film, Music, SlidersHorizontal, UploadCloud } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { MEDIA_ASSETS, type MediaAssetItem } from "@/lib/data/workspace-data";

type AssetFilter = "all" | MediaAssetItem["type"];

export function AssetLibraryPanel() {
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<AssetFilter>("all");
  const [assets, setAssets] = React.useState<MediaAssetItem[]>(MEDIA_ASSETS);
  const [refreshing, setRefreshing] = React.useState(false);

  const filterFn = React.useCallback(
    (asset: MediaAssetItem) => {
      const typeOk = filter === "all" || asset.type === filter;
      const queryOk =
        !query.trim() ||
        asset.name.toLowerCase().includes(query.toLowerCase()) ||
        asset.codec.toLowerCase().includes(query.toLowerCase());
      return typeOk && queryOk;
    },
    [query, filter]
  );

  const pagination = useFilteredPagination({
    items: assets,
    pageSize: 4,
    filterFn,
  });

  function handleFileSelected(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const isAudio = file.type.startsWith("audio/");
    const nextAsset: MediaAssetItem = {
      id: `ast_${Date.now()}`,
      name: file.name,
      type: isAudio ? "audio" : "video",
      resolution: isAudio ? "48kHz • Pending FFprobe" : "Pending FFprobe",
      codec: file.type || "Media Stream",
      duration: "00:00",
      size: `${Math.max(1, Math.round(file.size / (1024 * 1024)))} MB`,
      uploadedAt: "Just now",
    };
    setAssets((prev) => [nextAsset, ...prev]);
    pagination.resetPage();
  }

  function handleRefresh() {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 350);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Media Assets</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage A-roll footage, B-roll clips, audio stems, and reference videos.
          </p>
        </div>

        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-[#0B0D14] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E2233]">
          <UploadCloud className="h-4 w-4" />
          Upload Media
          <input
            type="file"
            accept="video/*,audio/*"
            onChange={handleFileSelected}
            className="hidden"
          />
        </label>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search files or codecs..."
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
        onRefresh={handleRefresh}
      />

      {refreshing ? (
        <LoadingState label="Syncing media bin..." />
      ) : pagination.totalItems === 0 ? (
        <EmptyState
          icon={Film}
          title="No assets match your search"
          description="Upload new media or reset your search filters to view your workspace bin."
          action={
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
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--brand-primary)]">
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
                        <p>{asset.duration} • {asset.size}</p>
                        <p className="text-[10px]">{asset.uploadedAt}</p>
                      </div>
                      <Badge variant="outline" className="capitalize">
                        {asset.type}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>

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
    </div>
  );
}
