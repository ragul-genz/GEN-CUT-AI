"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Film,
  Plus,
  RefreshCw,
  Trash2,
  UploadCloud,
  Video,
} from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { EmptyState } from "@/components/shared/empty-state";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import {
  extractClientVideoMetadata,
  formatDuration,
  formatFileSize,
  validateVideoFile,
} from "@/lib/media/video-validator";
import {
  analysisService,
  type EditingPlanStep,
  type ProjectAnalysisReport,
} from "@/services/analysis.service";
import { projectsService, type BackendProject } from "@/services/projects.service";
import { uploadsService } from "@/services/uploads.service";
import { cn } from "@/lib/utils";
import { AutoEditPipelinePanel } from "./auto-edit-pipeline-panel";
import { EditingPlanPanel } from "./editing-plan-panel";
import { RawAnalysisPanel } from "./raw-analysis-panel";
import { ReferenceAnalysisPanel } from "./reference-analysis-panel";

type SectionTab = "all" | "reference" | "raw" | "plan";

interface RawInputItem {
  filename: string;
  size_bytes?: number;
  duration_seconds?: number;
  width?: number;
  height?: number;
  fps?: number;
  codec?: string;
  object_key?: string;
}

interface ReferenceInputItem {
  filename: string;
  object_key?: string;
  size_bytes?: number;
  previewUrl?: string;
}

export function ReferenceIntelligenceWorkspace({ projectId }: { projectId: string }) {
  const { accessToken } = useAuth();
  const searchParams = useSearchParams();
  const autoStart = searchParams.get("autostart") === "1";
  const rawFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const refFileInputRef = React.useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [project, setProject] = React.useState<BackendProject | null>(null);
  const [sampleFallback, setSampleFallback] = React.useState(false);

  const [rawAssets, setRawAssets] = React.useState<RawInputItem[]>([]);
  const [referenceAsset, setReferenceAsset] = React.useState<ReferenceInputItem | null>(null);
  const [prompt, setPrompt] = React.useState("");

  const [uploadingRaw, setUploadingRaw] = React.useState(false);
  const [uploadingRef, setUploadingRef] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const [runningAnalysis, setRunningAnalysis] = React.useState(false);
  const [analysisError, setAnalysisError] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<ProjectAnalysisReport | null>(null);

  const [planItems, setPlanItems] = React.useState<EditingPlanStep[]>([]);
  const [approvalNotes, setApprovalNotes] = React.useState("");
  const [approving, setApproving] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);

  const [activeTab, setActiveTab] = React.useState<SectionTab>("all");

  React.useEffect(() => {
    let active = true;

    async function load() {
      if (!accessToken || accessToken === "dev-mock-token") {
        if (!active) return;
        setSampleFallback(false);
        setLoading(false);
        return;
      }

      try {
        const proj = await projectsService.getById(projectId, accessToken);
        if (!active) return;
        setProject(proj);
        setRawAssets(
          (proj.raw_assets ?? []).map((item, idx) => ({
            filename: String(item.filename ?? `clip_${idx + 1}.mp4`),
            size_bytes: typeof item.size_bytes === "number" ? item.size_bytes : undefined,
            duration_seconds:
              typeof item.duration_seconds === "number" ? item.duration_seconds : undefined,
            width: typeof item.width === "number" ? item.width : undefined,
            height: typeof item.height === "number" ? item.height : undefined,
            fps: typeof item.fps === "number" ? item.fps : undefined,
            codec: typeof item.codec === "string" ? item.codec : undefined,
            object_key: typeof item.object_key === "string" ? item.object_key : undefined,
          }))
        );
        if (proj.reference_asset) {
          setReferenceAsset(proj.reference_asset as unknown as ReferenceInputItem);
        }
        const savedPrompt = String((proj.instructions as Record<string, unknown>)?.prompt ?? "");
        setPrompt(savedPrompt);

        try {
          const existing = await analysisService.getAnalysisOptional(projectId, accessToken);
          if (!active) return;
          if (existing) {
            setReport(existing);
            setPlanItems(existing.editing_plan);
            setApprovalNotes(existing.approval_notes ?? "");
          }
        } catch (err) {
          if (!active) return;
          setAnalysisError(
            err instanceof Error
              ? err.message
              : "Failed to check existing project analysis."
          );
        }
      } catch {
        if (!active) return;
        setSampleFallback(false);
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [projectId, accessToken]);

  async function handleRawFilePick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadError(null);
    setUploadingRaw(true);

    const existingKeys = new Set(rawAssets.map((a) => `${a.filename}:${a.size_bytes ?? 0}`));
    try {
      for (const file of Array.from(files)) {
        const err = validateVideoFile(file, existingKeys);
        if (err) {
          setUploadError(err);
          continue;
        }
        const clientMeta = await extractClientVideoMetadata(file);
        const uploaded = await uploadsService.uploadMediaFile({
          file,
          kind: "raw",
          token: accessToken,
        });
        setRawAssets((prev) => [
          ...prev,
          {
            object_key: uploaded.object_key,
            filename: uploaded.filename,
            size_bytes: uploaded.bytes_written,
            duration_seconds: uploaded.metadata?.duration_seconds || clientMeta.durationSeconds,
            width: uploaded.metadata?.width || clientMeta.width,
            height: uploaded.metadata?.height || clientMeta.height,
            fps: uploaded.metadata?.fps,
            codec: uploaded.metadata?.codec,
          },
        ]);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "RAW video upload failed.");
    } finally {
      setUploadingRaw(false);
    }
  }

  async function handleReferencePick(file: File | undefined) {
    if (!file) return;
    setUploadError(null);
    const err = validateVideoFile(file);
    if (err) {
      setUploadError(err);
      return;
    }

    if (referenceAsset?.previewUrl) {
      URL.revokeObjectURL(referenceAsset.previewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setUploadingRef(true);
    try {
      const uploaded = await uploadsService.uploadMediaFile({
        file,
        kind: "reference",
        token: accessToken,
      });
      setReferenceAsset({
        filename: uploaded.filename,
        object_key: uploaded.object_key,
        size_bytes: uploaded.bytes_written,
        previewUrl,
      });
    } catch (errUpload) {
      URL.revokeObjectURL(previewUrl);
      setUploadError(
        errUpload instanceof Error ? errUpload.message : "Reference upload failed."
      );
    } finally {
      setUploadingRef(false);
    }
  }

  async function handleRunAnalysis() {
    setAnalysisError(null);
    setStatusMessage(null);
    if (rawAssets.length === 0) {
      setAnalysisError("Attach at least one validated RAW video clip before running analysis.");
      return;
    }
    setRunningAnalysis(true);

    try {
      const res = await analysisService.runAnalysis(
        projectId,
        {
          raw_assets: rawAssets as unknown as Array<Record<string, unknown>>,
          reference_asset: referenceAsset
            ? {
                filename: referenceAsset.filename,
                object_key: referenceAsset.object_key,
                size_bytes: referenceAsset.size_bytes,
              }
            : null,
          prompt,
        },
        accessToken
      );
      setReport(res);
      setPlanItems(res.editing_plan);
      setApprovalNotes(res.approval_notes ?? "");
      setStatusMessage("Intelligence pipeline completed. Review sections and approve your plan below.");
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : "Unable to run analysis. Ensure you are signed in to a saved PostgreSQL project."
      );
    } finally {
      setRunningAnalysis(false);
    }
  }

  async function handleApprovePlan() {
    setAnalysisError(null);
    setStatusMessage(null);
    setApproving(true);
    try {
      const res = await analysisService.approvePlan(
        projectId,
        {
          plan_items: planItems,
          approval_notes: approvalNotes || undefined,
        },
        accessToken
      );
      setReport(res);
      setPlanItems(res.editing_plan);
      setStatusMessage("Editing plan approved and saved. You can now open the AI Editor timeline.");
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : "Failed to save editing plan approval."
      );
    } finally {
      setApproving(false);
    }
  }

  if (loading) {
    return <LoadingState variant="cards" />;
  }

  if (!project && !sampleFallback) {
    return (
      <EmptyState
        icon={Film}
        title="Project not found"
        description="Sign in as the project owner or create a new project with uploaded media to run Reference Video Intelligence."
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href={ROUTES.app.projects}>Back to My Projects</Link>
            </Button>
            <Button asChild size="sm">
              <Link href={ROUTES.app.newProject}>Create New Project</Link>
            </Button>
          </div>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
            <Link href={ROUTES.app.projects} className="inline-flex items-center gap-1 hover:text-[var(--foreground)]">
              <ArrowLeft className="h-3.5 w-3.5" />
              My Projects
            </Link>
            <span>/</span>
            <span className="font-mono">{project ? project.title : projectId}</span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            Reference Video Intelligence
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Compare reference pacing against RAW footage diagnostics and approve your structured editing plan.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          {report ? (
            <Badge variant={report.ai_backend_connected ? "success" : "warning"}>
              {report.ai_backend_connected
                ? `AI Connected: ${report.ai_provider}`
                : "AI Inference Not Connected (Preview Mode)"}
            </Badge>
          ) : (
            <Badge variant="outline">Ready for Inspection</Badge>
          )}
        </div>
      </div>

      {/* Transparency Notice Banner — Never claims results are real AI unless AI backend is connected */}
      <div className="flex items-start gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <div className="space-y-1">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            {report?.ai_backend_connected
              ? `Connected to live AI provider (${report.ai_provider})`
              : "AI Vision & Speech Recognition Backend Not Connected — Integration-Ready Preview"}
          </p>
          <p className="leading-relaxed text-amber-800/90 dark:text-amber-300/90">
            {report?.disclaimer ??
              "Uploaded media streams are inspected with real FFprobe when persisted in local storage. Creative scene semantics, ASR transcripts, and suggested editing plans below use integration-ready preview schemas until a multimodal AI worker is connected."}
          </p>
        </div>
      </div>

      {sampleFallback ? (
        <AuthFormBanner
          variant="info"
          message="You opened a local workspace sample ID. Create a real project in New Project to run FFprobe & persist an approved editing plan to PostgreSQL."
        />
      ) : null}

      {uploadError ? <AuthFormBanner variant="error" message={uploadError} /> : null}
      {analysisError ? <AuthFormBanner variant="error" message={analysisError} /> : null}
      {statusMessage ? <AuthFormBanner variant="success" message={statusMessage} /> : null}

      {project ? (
        <AutoEditPipelinePanel
          project={project}
          accessToken={accessToken}
          autoStart={autoStart}
          onAnalysisCompleted={() => {
            void analysisService
              .getAnalysisOptional(projectId, accessToken)
              .then((existing) => {
                if (existing) {
                  setReport(existing);
                  setPlanItems(existing.editing_plan);
                  setApprovalNotes(existing.approval_notes ?? "");
                }
              })
              .catch(() => {});
          }}
        />
      ) : null}

      {/* Inputs: 1. RAW footage, 2. Reference video, 3. Optional editing prompt */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle>Analysis Inputs</CardTitle>
          <Button
            type="button"
            variant="gradient"
            disabled={runningAnalysis || sampleFallback}
            onClick={() => void handleRunAnalysis()}
          >
            <Activity className="h-4 w-4" />
            {runningAnalysis ? "Running Analysis..." : report ? "Re-Run Intelligence Analysis" : "Run Intelligence Analysis"}
          </Button>
        </CardHeader>

        <CardContent className="grid gap-6 lg:grid-cols-3">
          {/* 1. RAW Footage */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">1. RAW Footage ({rawAssets.length})</label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingRaw || sampleFallback}
                onClick={() => rawFileInputRef.current?.click()}
              >
                <Plus className="h-3.5 w-3.5" />
                {uploadingRaw ? "Uploading..." : "Add Clip"}
              </Button>
              <input
                ref={rawFileInputRef}
                type="file"
                multiple
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  void handleRawFilePick(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            {rawAssets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--muted-foreground)]">
                No RAW clips attached yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {rawAssets.map((clip, index) => (
                  <div
                    key={`${clip.filename}-${index}`}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono font-medium">{clip.filename}</p>
                      <p className="font-mono text-[10px] text-[var(--muted-foreground)]">
                        {clip.width ? `${clip.width}×${clip.height}` : "Video"} •{" "}
                        {formatDuration(clip.duration_seconds ?? 0)} •{" "}
                        {formatFileSize(clip.size_bytes ?? 0)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove RAW clip ${clip.filename}`}
                      onClick={() =>
                        setRawAssets((prev) => prev.filter((_, i) => i !== index))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[var(--muted-foreground)] hover:text-[var(--danger)]" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 2. Reference Video */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold">2. Reference Video</label>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={uploadingRef || sampleFallback}
                onClick={() => refFileInputRef.current?.click()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {uploadingRef
                  ? "Uploading..."
                  : referenceAsset
                    ? "Replace"
                    : "Upload Reference"}
              </Button>
              <input
                ref={refFileInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  void handleReferencePick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </div>

            {referenceAsset ? (
              <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                {referenceAsset.previewUrl ? (
                  <video
                    controls
                    src={referenceAsset.previewUrl}
                    className="aspect-video w-full rounded-lg bg-black object-contain"
                  />
                ) : (
                  <div className="flex items-center gap-2 text-[var(--brand-primary)]">
                    <Video className="h-4 w-4 shrink-0" />
                    <span className="truncate font-mono font-semibold">
                      {referenceAsset.filename}
                    </span>
                  </div>
                )}
                <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
                  {referenceAsset.filename}
                  {referenceAsset.size_bytes
                    ? ` • ${formatFileSize(referenceAsset.size_bytes)}`
                    : ""}
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={sampleFallback}
                onClick={() => refFileInputRef.current?.click()}
                className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-xs text-[var(--muted-foreground)] hover:border-[var(--brand-primary)]"
              >
                <UploadCloud className="h-4 w-4 text-[var(--brand-primary)]" />
                Upload Reference Benchmark
              </button>
            )}
          </div>

          {/* 3. Optional Editing Prompt */}
          <div className="space-y-2">
            <label className="text-xs font-semibold">3. Optional Editing Prompt</label>
            <textarea
              rows={5}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Match reference hook energy in the first 4 seconds, keep dialogue pauses under 350ms, and place product B-roll over feature mentions..."
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-xs focus-visible:border-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-tint)]"
            />
          </div>
        </CardContent>
      </Card>

      {/* Output Sections */}
      {report ? (
        <div className="space-y-5">
          {/* Section Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: "All Intelligence Sections" },
                { id: "reference", label: "Reference Analysis (11)" },
                { id: "raw", label: "RAW Footage Analysis (7)" },
                { id: "plan", label: `AI Editing Plan (${planItems.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "rounded-lg border px-3.5 py-1.5 text-xs font-medium transition-colors",
                  activeTab === tab.id
                    ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "all" || activeTab === "reference" ? (
            <ReferenceAnalysisPanel
              analysis={report.reference_analysis}
              aiConnected={report.ai_backend_connected}
            />
          ) : null}

          {activeTab === "all" || activeTab === "raw" ? (
            <RawAnalysisPanel
              analysis={report.raw_analysis}
              aiConnected={report.ai_backend_connected}
            />
          ) : null}

          {activeTab === "all" || activeTab === "plan" ? (
            <EditingPlanPanel
              projectId={projectId}
              planItems={planItems}
              onChangePlan={setPlanItems}
              approvalNotes={approvalNotes}
              onChangeNotes={setApprovalNotes}
              approved={report.approved}
              approvedAt={report.approved_at}
              approving={approving}
              onApprove={() => void handleApprovePlan()}
            />
          ) : null}
        </div>
      ) : !sampleFallback ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <Film className="h-8 w-8 text-[var(--brand-primary)]" />
            <div className="space-y-1">
              <p className="text-sm font-semibold">No analysis generated yet for this project</p>
              <p className="max-w-md text-xs text-[var(--muted-foreground)]">
                Confirm your RAW footage, optional reference video, and prompt above, then click Run Intelligence Analysis.
              </p>
            </div>
            <Button type="button" variant="gradient" onClick={() => void handleRunAnalysis()}>
              <Activity className="h-4 w-4" />
              Run Intelligence Analysis
            </Button>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
