"use client";

import * as React from "react";
import { Download, Play, RotateCcw, Trash2, UploadCloud, X, XCircle } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { aiEngineService, type AiProcessingJob } from "@/services/ai-engine.service";
import {
  renderEngineService,
  type Step9eRenderJobStatus,
} from "@/services/render-engine.service";
import { getMediaStreamUrl } from "@/services/timeline.service";

type QueueStatus = "all" | "completed" | "processing" | "queued" | "failed";

interface UnifiedJobRow {
  id: string;
  title: string;
  jobType: string;
  subtitle: string;
  status: "completed" | "processing" | "queued" | "failed";
  progress: number;
  outputKey?: string | null;
  errorMessage?: string | null;
  isLive: boolean;
}

function mapLiveJob(row: AiProcessingJob): UnifiedJobRow {
  const normalizedStatus: UnifiedJobRow["status"] =
    row.status === "completed" ||
    row.status === "processing" ||
    row.status === "queued" ||
    row.status === "failed"
      ? row.status
      : "queued";

  return {
    id: row.id,
    title: row.job_type.replace("_", " ").toUpperCase(),
    jobType: row.job_type,
    subtitle: `${row.stage_message} • ${new Date(row.updated_at).toLocaleTimeString()}`,
    status: normalizedStatus,
    progress: row.progress,
    outputKey: row.output_key,
    errorMessage: row.error_message,
    isLive: true,
  };
}

export default function ExportHistoryPage() {
  const { accessToken } = useAuth();
  const [liveJobs, setLiveJobs] = React.useState<UnifiedJobRow[]>([]);
  const [renderJobs, setRenderJobs] = React.useState<Step9eRenderJobStatus[]>([]);
  const [hasLiveSession, setHasLiveSession] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<QueueStatus>("all");
  const [refreshing, setRefreshing] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);

  React.useEffect(() => {
    if (!accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    Promise.all([
      aiEngineService.listJobs(undefined, accessToken).catch(() => []),
      renderEngineService.listHistory(undefined, accessToken).catch(() => []),
    ])
      .then(([rows, rRows]) => {
        if (!active) return;
        setHasLiveSession(true);
        setLiveJobs(rows.map(mapLiveJob));
        setRenderJobs(rRows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [accessToken, refreshTick]);

  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [previewLabel, setPreviewLabel] = React.useState<string>("");

  async function previewRenderArtifact(rj: Step9eRenderJobStatus) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const blob = await renderEngineService.downloadArtifactBlob(rj.id, "mp4", accessToken);
    setPreviewUrl(URL.createObjectURL(blob));
    setPreviewLabel(`${rj.aspect_ratio} • ${rj.resolution} @ ${rj.fps} FPS`);
  }

  async function downloadRenderArtifact(jobId: string, format: "mp4" | "srt" | "vtt") {
    const blob = await renderEngineService.downloadArtifactBlob(jobId, format, accessToken);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gencut_${jobId.slice(0, 8)}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const combinedRows: UnifiedJobRow[] = React.useMemo(() => {
    return hasLiveSession ? liveJobs : [];
  }, [hasLiveSession, liveJobs]);

  const filterFn = React.useCallback(
    (job: UnifiedJobRow) => {
      const statusOk = statusFilter === "all" || job.status === statusFilter;
      const queryOk =
        !query.trim() ||
        job.title.toLowerCase().includes(query.toLowerCase()) ||
        job.id.toLowerCase().includes(query.toLowerCase()) ||
        job.subtitle.toLowerCase().includes(query.toLowerCase());
      return statusOk && queryOk;
    },
    [query, statusFilter]
  );

  const pagination = useFilteredPagination({
    items: combinedRows,
    pageSize: 6,
    filterFn,
  });

  async function retryJob(id: string) {
    if (accessToken && accessToken !== "dev-mock-token") {
      try {
        const retried = await aiEngineService.retryJob(id, accessToken);
        setLiveJobs((prev) => prev.map((j) => (j.id === id ? mapLiveJob(retried) : j)));
        return;
      } catch {
        // fallback below
      }
    }
    setLiveJobs((prev) =>
      prev.map((j) => (j.id === id ? { ...j, status: "processing", progress: 15 } : j))
    );
  }

  function handleRefresh() {
    setRefreshing(true);
    setRefreshTick((t) => t + 1);
    setTimeout(() => setRefreshing(false), 350);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">AI Processing & Export Queue</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Monitor Celery & FFmpeg analysis, transcription, scene detection, and MP4 render jobs.
        </p>
      </div>

      {renderJobs.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Download className="h-4 w-4 text-[var(--brand-primary)]" />
              Master Video Exports ({renderJobs.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {renderJobs.map((rj) => (
              <div
                key={rj.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border)] p-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {rj.id.slice(0, 8)}
                    </span>
                    <span className="text-sm font-semibold">
                      {rj.aspect_ratio} • {rj.resolution} @ {rj.fps} FPS ({rj.rendered_duration_seconds}s)
                    </span>
                    <Badge
                      variant={
                        rj.status === "completed"
                          ? "success"
                          : rj.status === "failed" || rj.status === "cancelled"
                            ? "danger"
                            : "default"
                      }
                    >
                      {rj.status} ({rj.progress}%)
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-[var(--muted-foreground)]">{rj.stage_message}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {rj.status === "completed" ? (
                    <>
                      <Button size="sm" variant="gradient" onClick={() => void previewRenderArtifact(rj)}>
                        <Play className="h-3.5 w-3.5" />
                        Preview
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => void downloadRenderArtifact(rj.id, "mp4")}>
                        <Download className="h-3.5 w-3.5" />
                        MP4
                      </Button>
                      {rj.srt_output_key ? (
                        <Button size="sm" variant="outline" onClick={() => void downloadRenderArtifact(rj.id, "srt")}>
                          SRT
                        </Button>
                      ) : null}
                      {rj.vtt_output_key ? (
                        <Button size="sm" variant="outline" onClick={() => void downloadRenderArtifact(rj.id, "vtt")}>
                          VTT
                        </Button>
                      ) : null}
                    </>
                  ) : null}
                  {rj.status === "queued" || rj.status === "processing" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void renderEngineService.cancel(rj.id, accessToken).then(handleRefresh)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel
                    </Button>
                  ) : null}
                  {rj.status === "failed" || rj.status === "cancelled" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void renderEngineService.retry(rj.id, accessToken).then(handleRefresh)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </Button>
                  ) : null}
                  {rj.status !== "queued" && rj.status !== "processing" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Delete export ${rj.id}`}
                      onClick={() => void renderEngineService.deleteExport(rj.id, accessToken).then(handleRefresh)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {previewUrl ? (
        <Card className="border-indigo-500/40 bg-[#0B0D14]">
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm">Master MP4 Preview ({previewLabel})</CardTitle>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </CardHeader>
          <CardContent>
            <video src={previewUrl} controls autoPlay className="max-h-[420px] w-full rounded-lg bg-black" />
          </CardContent>
        </Card>
      ) : null}

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search job ID, task type, or stage..."
        filterValue={statusFilter}
        onFilterChange={(val) => {
          setStatusFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All" },
          { value: "completed", label: "Completed" },
          { value: "processing", label: "Processing" },
          { value: "queued", label: "Queued" },
          { value: "failed", label: "Failed" },
        ]}
        isRefreshing={refreshing}
        onRefresh={handleRefresh}
      />

      {refreshing ? (
        <LoadingState label="Checking FFmpeg & Celery task queue..." />
      ) : pagination.totalItems === 0 ? (
        <EmptyState
          icon={UploadCloud}
          title="No jobs found"
          description="No AI processing or export jobs matched your filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UploadCloud className="h-4 w-4 text-[var(--brand-primary)]" />
              Background Task Queue ({pagination.totalItems})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y divide-[var(--border)]">
              {pagination.paginatedItems.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--muted-foreground)]">
                        {job.id.slice(0, 8)}
                      </span>
                      <span className="text-sm font-semibold">{job.title}</span>
                    </div>
                    <p className="font-mono text-xs text-[var(--muted-foreground)]">
                      {job.subtitle}
                    </p>
                    {job.errorMessage ? (
                      <p className="text-xs text-[var(--danger)]">{job.errorMessage}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="w-28">
                      <div className="mb-1 flex justify-between font-mono text-[10px] text-[var(--muted-foreground)]">
                        <span>{job.status}</span>
                        <span>{job.progress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div
                          className="h-full bg-[var(--brand-primary)] transition-all"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </div>

                    <Badge
                      variant={
                        job.status === "completed"
                          ? "success"
                          : job.status === "failed"
                            ? "danger"
                            : "default"
                      }
                    >
                      {job.status}
                    </Badge>

                    {job.status === "completed" && job.outputKey ? (
                      <Button asChild variant="outline" size="sm">
                        <a
                          href={getMediaStreamUrl(job.outputKey, accessToken)}
                          download
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                      </Button>
                    ) : job.status === "failed" ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void retryJob(job.id)}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Retry
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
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
