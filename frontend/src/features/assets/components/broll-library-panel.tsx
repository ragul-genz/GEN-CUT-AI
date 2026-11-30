"use client";

import * as React from "react";
import {
  CheckCircle2,
  Film,
  Heart,
  Layers,
  Play,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  BROLL_CATEGORIES,
  brollService,
  type BrollAssetItem,
  type BrollRecommendation,
} from "@/services/broll.service";
import { getMediaStreamUrl } from "@/services/timeline.service";
import { cn } from "@/lib/utils";

interface BrollLibraryPanelProps {
  compact?: boolean;
  projectId?: string;
  defaultAspectRatio?: string;
  selectedClipTitle?: string | null;
  onInsertClip?: (asset: BrollAssetItem, suggestedDurationSec?: number) => void;
  onReplaceSelectedClip?: (asset: BrollAssetItem) => void;
}

export function BrollLibraryPanel({
  compact = false,
  projectId,
  defaultAspectRatio = "16:9",
  selectedClipTitle = null,
  onInsertClip,
  onReplaceSelectedClip,
}: BrollLibraryPanelProps) {
  const { accessToken } = useAuth();
  const [items, setItems] = React.useState<BrollAssetItem[]>([]);
  const [categories, setCategories] = React.useState<Array<{ category: string; count: number }>>([]);
  const [selectedCategory, setSelectedCategory] = React.useState<string>("All");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [favouritesOnly, setFavouritesOnly] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [previewAsset, setPreviewAsset] = React.useState<BrollAssetItem | null>(null);

  const syncKey = accessToken
    ? `${accessToken}:${selectedCategory}:${searchQuery.trim()}:${favouritesOnly}:${refreshTick}`
    : null;
  const loading = Boolean(syncKey && loadedKey !== syncKey);

  // Context-aware AI B-Roll recommendation state
  const [sceneSubject, setSceneSubject] = React.useState("");
  const [spokenTopic, setSpokenTopic] = React.useState("");
  const [mood, setMood] = React.useState("");
  const [pacing, setPacing] = React.useState<"" | "slow" | "medium" | "fast">("");
  const [recommending, setRecommending] = React.useState(false);
  const [recommendations, setRecommendations] = React.useState<BrollRecommendation[]>([]);
  const [recommendMeta, setRecommendMeta] = React.useState<{
    modelUsed: string;
    summary: string;
  } | null>(null);

  React.useEffect(() => {
    if (!accessToken || !syncKey) return;
    let active = true;
    brollService
      .list(
        {
          category: selectedCategory,
          q: searchQuery.trim() || undefined,
          favourites_only: favouritesOnly,
        },
        accessToken
      )
      .then((res) => {
        if (!active) return;
        setError(null);
        setItems(res.items);
        setCategories(res.categories);
        setPreviewAsset((prev) => {
          if (prev && res.items.some((i) => i.id === prev.id)) return prev;
          return res.items[0] ?? null;
        });
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load B-Roll catalog.");
      })
      .finally(() => {
        if (active) setLoadedKey(syncKey);
      });
    return () => {
      active = false;
    };
  }, [accessToken, syncKey, selectedCategory, searchQuery, favouritesOnly]);

  const handleToggleFavourite = async (asset: BrollAssetItem) => {
    if (!accessToken) return;
    try {
      const updated = await brollService.toggleFavourite(asset.id, !asset.is_favourite, accessToken);
      setItems((prev) =>
        prev
          .map((item) => (item.id === asset.id ? updated : item))
          .filter((item) => (!favouritesOnly ? true : item.is_favourite))
      );
      setRecommendations((prev) =>
        prev.map((rec) => (rec.asset.id === asset.id ? { ...rec, asset: updated } : rec))
      );
      if (previewAsset?.id === asset.id) {
        setPreviewAsset(updated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update favourite.");
    }
  };

  const handleRecommend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !sceneSubject.trim()) return;
    setRecommending(true);
    setError(null);
    try {
      const res = await brollService.recommend(
        {
          project_id: projectId,
          scene_subject: sceneSubject.trim(),
          spoken_topic: spokenTopic.trim(),
          mood: mood.trim(),
          pacing,
          aspect_ratio: defaultAspectRatio,
          limit: compact ? 3 : 5,
        },
        accessToken
      );
      setRecommendations(res.recommendations);
      setRecommendMeta({ modelUsed: res.model_used, summary: res.context_summary });
      if (res.recommendations[0]) {
        setPreviewAsset(res.recommendations[0].asset);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate AI B-Roll recommendations.");
    } finally {
      setRecommending(false);
    }
  };

  const categoryList = categories.length > 0
    ? categories
    : BROLL_CATEGORIES.map((c) => ({ category: c, count: 0 }));

  return (
    <div className={cn("space-y-4", compact && "space-y-3")}>
      {/* Preview Player */}
      {previewAsset && (
        <div className="rounded-lg border border-border-subtle bg-bg-elevated/90 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-text-primary">{previewAsset.title}</p>
              <p className="truncate text-[11px] text-text-muted">
                {previewAsset.category} · {previewAsset.duration_seconds}s · {previewAsset.aspect_ratio} ·{" "}
                {previewAsset.license_type}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleToggleFavourite(previewAsset)}
              className={cn(
                "inline-flex items-center gap-1 rounded border px-2 py-1 text-[11px] transition-colors",
                previewAsset.is_favourite
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  : "border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary"
              )}
            >
              <Heart className={cn("h-3 w-3", previewAsset.is_favourite && "fill-current")} />
              {previewAsset.is_favourite ? "Saved" : "Favourite"}
            </button>
          </div>
          <div className="overflow-hidden rounded-md border border-border-subtle bg-black">
            <video
              key={previewAsset.id}
              src={getMediaStreamUrl(previewAsset.object_key, accessToken)}
              controls
              preload="metadata"
              className={cn("w-full object-contain", compact ? "max-h-36" : "max-h-56")}
            />
          </div>
          {(onInsertClip || onReplaceSelectedClip) && (
            <div className="mt-2 flex flex-wrap gap-2">
              {onInsertClip && (
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => onInsertClip(previewAsset)}
                >
                  <Layers className="mr-1 h-3 w-3" />
                  Insert to V2 B-Roll
                </Button>
              )}
              {onReplaceSelectedClip && selectedClipTitle && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-7 text-xs"
                  onClick={() => onReplaceSelectedClip(previewAsset)}
                >
                  Replace &ldquo;{selectedClipTitle.slice(0, 16)}&rdquo;
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Context-Aware AI B-Roll Recommender */}
      <form
        onSubmit={handleRecommend}
        className="rounded-lg border border-border-subtle bg-bg-surface/80 p-3 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
            <Sparkles className="h-3.5 w-3.5 text-accent-primary" />
            AI Context-Aware B-Roll Recommender
          </div>
          {recommendMeta && (
            <Badge variant="outline" className="text-[10px]">
              {recommendMeta.modelUsed}
            </Badge>
          )}
        </div>
        <div className={cn("grid gap-2", compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-4")}>
          <input
            type="text"
            value={sceneSubject}
            onChange={(e) => setSceneSubject(e.target.value)}
            placeholder="Scene subject (e.g. AI software demo)"
            className="h-8 rounded border border-border-subtle bg-bg-elevated px-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
          <input
            type="text"
            value={spokenTopic}
            onChange={(e) => setSpokenTopic(e.target.value)}
            placeholder="Spoken topic / narration"
            className="h-8 rounded border border-border-subtle bg-bg-elevated px-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
          />
          <div className="flex gap-1.5">
            <input
              type="text"
              value={mood}
              onChange={(e) => setMood(e.target.value)}
              placeholder="Mood (calm, hype...)"
              className="h-8 w-full rounded border border-border-subtle bg-bg-elevated px-2 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
            />
            <select
              value={pacing}
              onChange={(e) => setPacing(e.target.value as "" | "slow" | "medium" | "fast")}
              className="h-8 rounded border border-border-subtle bg-bg-elevated px-2 text-xs text-text-primary focus:border-accent-primary focus:outline-none"
            >
              <option value="">Any pace</option>
              <option value="slow">Slow</option>
              <option value="medium">Medium</option>
              <option value="fast">Fast</option>
            </select>
          </div>
          <Button
            type="submit"
            size="sm"
            disabled={recommending || !sceneSubject.trim()}
            className="h-8 text-xs"
          >
            {recommending ? "Matching..." : "Recommend B-Roll"}
          </Button>
        </div>

        {recommendations.length > 0 && (
          <div className="mt-2 space-y-1.5 border-t border-border-subtle pt-2">
            {recommendMeta?.summary && (
              <p className="text-[11px] text-text-secondary">{recommendMeta.summary}</p>
            )}
            <div className={cn("grid gap-2", compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-3")}>
              {recommendations.map((rec) => (
                <div
                  key={rec.asset.id}
                  className="rounded border border-accent-primary/30 bg-bg-elevated p-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-semibold text-text-primary">{rec.asset.title}</span>
                    <Badge variant="outline" className="shrink-0 text-[10px] text-emerald-300">
                      {Math.round(rec.relevance_score * 100)}% match
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-text-secondary">{rec.match_reason}</p>
                  <p className="mt-0.5 text-[10px] text-text-muted">{rec.continuity_note}</p>
                  <div className="mt-2 flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="h-6 px-2 text-[11px]"
                      onClick={() => setPreviewAsset(rec.asset)}
                    >
                      <Play className="mr-1 h-2.5 w-2.5" />
                      Preview
                    </Button>
                    {onInsertClip && (
                      <Button
                        type="button"
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => onInsertClip(rec.asset, rec.suggested_duration_sec)}
                      >
                        Insert ({rec.suggested_duration_sec}s)
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Search & Category Filter */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-text-muted" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search B-Roll by topic, mood, tags..."
              className="h-8 w-full rounded border border-border-subtle bg-bg-elevated pl-8 pr-2.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-primary focus:outline-none"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant={favouritesOnly ? "default" : "secondary"}
            className="h-8 text-xs"
            onClick={() => setFavouritesOnly((prev) => !prev)}
          >
            <Heart className={cn("mr-1 h-3 w-3", favouritesOnly && "fill-current")} />
            Favourites
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 px-2 text-xs"
            onClick={() => setRefreshTick((t) => t + 1)}
            aria-label="Refresh B-Roll"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("All")}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
              selectedCategory === "All"
                ? "border-accent-primary bg-accent-primary/15 text-text-primary"
                : "border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary"
            )}
          >
            All
          </button>
          {categoryList.map((cat) => (
            <button
              key={cat.category}
              type="button"
              onClick={() => setSelectedCategory(cat.category)}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors",
                selectedCategory === cat.category
                  ? "border-accent-primary bg-accent-primary/15 text-text-primary"
                  : "border-border-subtle bg-bg-surface text-text-secondary hover:text-text-primary"
              )}
            >
              {cat.category}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* B-Roll Grid */}
      {loading ? (
        <div className="py-6 text-center text-xs text-text-muted">Loading B-Roll catalog...</div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border-subtle py-8 text-center text-xs text-text-muted">
          No B-Roll clips matched your filter.
        </div>
      ) : (
        <div className={cn("grid gap-2.5", compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3")}>
          {items.map((asset) => {
            const isSelectedPreview = previewAsset?.id === asset.id;
            return (
              <div
                key={asset.id}
                className={cn(
                  "flex flex-col justify-between rounded-lg border p-2.5 transition-colors",
                  isSelectedPreview
                    ? "border-accent-primary bg-bg-elevated"
                    : "border-border-subtle bg-bg-surface hover:border-border-default"
                )}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">{asset.title}</p>
                      <p className="text-[11px] text-text-muted">
                        {asset.category} · {asset.mood} · {asset.pacing} · {asset.duration_seconds}s
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleToggleFavourite(asset)}
                      aria-label={`Favourite ${asset.title}`}
                      className={cn(
                        "rounded p-1 transition-colors",
                        asset.is_favourite
                          ? "text-rose-400 hover:bg-rose-500/10"
                          : "text-text-muted hover:text-text-primary"
                      )}
                    >
                      <Heart className={cn("h-3.5 w-3.5", asset.is_favourite && "fill-current")} />
                    </button>
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] text-text-secondary">
                    {asset.description}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <Badge variant="outline" className="text-[10px]">
                      <CheckCircle2 className="mr-1 h-2.5 w-2.5 text-emerald-400" />
                      {asset.license_type}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      {asset.aspect_ratio}
                    </Badge>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="h-7 px-2 text-[11px]"
                    onClick={() => setPreviewAsset(asset)}
                  >
                    <Film className="mr-1 h-3 w-3" />
                    Preview
                  </Button>
                  {onInsertClip && (
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => onInsertClip(asset)}
                    >
                      Insert
                    </Button>
                  )}
                  {onReplaceSelectedClip && selectedClipTitle && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-[11px]"
                      onClick={() => onReplaceSelectedClip(asset)}
                    >
                      Replace
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
