"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  Film,
  FolderKanban,
  Languages,
  PlusSquare,
  Scissors,
  Sparkles,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import { aiEngineService, type AiProcessingJob } from "@/services/ai-engine.service";
import { billingService, type BillingOverview } from "@/services/billing.service";
import { projectsService, type BackendProject } from "@/services/projects.service";
import {
  renderEngineService,
  type Step9eRenderJobStatus,
} from "@/services/render-engine.service";

const AI_TOOL_CARDS = [
  {
    title: "AI Auto-Edit Pipeline",
    engine: "Qwen2.5 + Qwen3-VL",
    description: "Upload footage, describe your cut, and generate an edited timeline automatically.",
    href: ROUTES.app.newProject,
    icon: Wand2,
  },
  {
    title: "Scene & Motion Detection",
    engine: "PySceneDetect + OpenCV",
    description: "Automatic shot boundaries, thumbnails, motion scoring, and waveform extraction.",
    href: ROUTES.app.aiTools,
    icon: Activity,
  },
  {
    title: "English & Tamil Captions",
    engine: "Faster-Whisper + Silero VAD",
    description: "Speech transcription, pause/silence trimming, and styled SRT/VTT burn-in.",
    href: ROUTES.app.aiTools,
    icon: Languages,
  },
  {
    title: "Manual Timeline & Export",
    engine: "FFmpeg H.264 / AAC",
    description: "Multi-track clip trimming, audio mixing, LUT grading, and 9:16 / 16:9 / 1:1 export.",
    href: ROUTES.app.aiEditor,
    icon: Scissors,
  },
] as const;

function getFirstThumbInfo(project: BackendProject): {
  filename: string;
  durationSec: number;
  clipCount: number;
} {
  const assets = Array.isArray(project.raw_assets) ? project.raw_assets : [];
  const first = (assets[0] ?? {}) as Record<string, unknown>;
  const filename = String(first.filename ?? first.file_name ?? "Sequence Clip");
  const totalDur = assets.reduce(
    (sum, item) => sum + Number((item as Record<string, unknown>).duration_seconds ?? 0),
    0
  );
  return {
    filename,
    durationSec: Math.round(totalDur * 10) / 10,
    clipCount: assets.length,
  };
}

export function DashboardOverview() {
  const { user, accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [loadedToken, setLoadedToken] = React.useState<string | null>(null);
  const [realProjects, setRealProjects] = React.useState<BackendProject[]>([]);
  const [realRenders, setRealRenders] = React.useState<Step9eRenderJobStatus[]>([]);
  const [realAiJobs, setRealAiJobs] = React.useState<AiProcessingJob[]>([]);
  const [billingSummary, setBillingSummary] = React.useState<BillingOverview | null>(null);

  React.useEffect(() => {
    if (!isRealSession || !accessToken) return;
    let active = true;
    Promise.all([
      projectsService.list(accessToken).catch(() => []),
      renderEngineService.listHistory(undefined, accessToken).catch(() => []),
      aiEngineService.listJobs(undefined, accessToken).catch(() => []),
      billingService.getSummary(accessToken).catch(() => null),
    ]).then(([projs, renders, jobs, billing]) => {
      if (!active) return;
      setRealProjects(projs);
      setRealRenders(renders);
      setRealAiJobs(jobs);
      setBillingSummary(billing);
      setLoadedToken(accessToken);
    });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken]);

  const loading = isRealSession && loadedToken !== accessToken;

  async function handleDownloadExport(jobId: string) {
    if (!isRealSession) return;
    const blob = await renderEngineService.downloadArtifactBlob(jobId, "mp4", accessToken);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `gencut_${jobId.slice(0, 8)}.mp4`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const totalProjects = realProjects.length;
  const completedRenders = realRenders.filter((r) => r.status === "completed");
  const completedProjects = realProjects.filter(
    (p) => p.status === "ready" || p.status === "completed"
  ).length;
  const processingCount =
    realRenders.filter((r) => r.status === "queued" || r.status === "processing").length +
    realAiJobs.filter((j) => j.status === "queued" || j.status === "processing").length;
  const totalRenderedMinutes =
    Math.round(
      (completedRenders.reduce((acc, r) => acc + (r.rendered_duration_seconds || 0), 0) / 60) * 10
    ) / 10;

  const firstName = user?.fullName?.split(" ")[0] || null;
  const planLabel = (user?.planTier ?? "starter").toUpperCase();
  const primaryEditorHref = realProjects[0]
    ? ROUTES.app.editor(realProjects[0].id)
    : ROUTES.app.newProject;

  return (
    <div className="space-y-6">
      {/* Studio Command Bar */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded bg-[var(--brand-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#818cf8]">
              <Sparkles className="h-3 w-3" />
              AI VIDEO STUDIO
            </span>
            <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
              {planLabel} PLAN
            </span>
          </div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            {firstName ? `${firstName}'s Editing Workstation` : "GEN CUT AI Editing Workstation"}
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Upload raw footage, describe the edit you want, and let AI assemble, caption, and render your cut.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.app.newProject}>
              <UploadCloud className="h-4 w-4" />
              Upload Raw Footage
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={primaryEditorHref}>
              <Scissors className="h-4 w-4" />
              Open Manual Editor
            </Link>
          </Button>
          <Button asChild variant="gradient" size="default">
            <Link href={ROUTES.app.newProject}>
              <PlusSquare className="h-4 w-4" />
              Create New Project
            </Link>
          </Button>
        </div>
      </section>

      {!isRealSession ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <span>
            You are viewing an unauthenticated workspace shell. Sign in with your account to upload raw footage, run Qwen &amp; Whisper pipelines, and persist PostgreSQL projects.
          </span>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.auth.login}>Sign In</Link>
          </Button>
        </div>
      ) : null}

      {/* Real Workspace Telemetry Cards */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Projects
            </CardTitle>
            <FolderKanban className="h-4 w-4 text-[#818cf8]" />
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">{totalProjects}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Persisted sequences in database
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Processing Jobs
            </CardTitle>
            <Clock className="h-4 w-4 text-[#7c5cff]" />
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">{processingCount}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Active Celery / FFmpeg / Qwen tasks
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Completed Projects
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-semibold">
              {completedProjects}{" "}
              <span className="text-xs font-normal text-[var(--muted-foreground)]">
                ({completedRenders.length} exports)
              </span>
            </p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Ready for preview &amp; MP4 download
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Available Credits
            </CardTitle>
            <Sparkles className="h-4 w-4 text-[#818cf8]" />
          </CardHeader>
          <CardContent>
            <p className="font-mono text-lg font-semibold">
              {billingSummary
                ? `${billingSummary.balance.available_credits} CREDITS`
                : `${planLabel} TIER`}{" "}
              <span className="text-xs font-normal text-[var(--muted-foreground)]">
                • {totalRenderedMinutes}m rendered
              </span>
            </p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              {billingSummary
                ? `${billingSummary.subscription.plan_name} plan • ${billingSummary.monthly_credits_used} used this month`
                : "Sign in to load live credit balance"}
            </p>
          </CardContent>
        </Card>
      </section>

      {/* Recent Projects & Recent Exports */}
      <section className="grid gap-6 xl:grid-cols-[1.35fr_0.65fr]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--border)] pb-4">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <FolderKanban className="h-4 w-4 text-[#818cf8]" />
              Recent Projects
            </CardTitle>
            <Link
              href={ROUTES.app.projects}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#818cf8] hover:underline"
            >
              View All <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="pt-4">
            {loading ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {[1, 2].map((n) => (
                  <div
                    key={n}
                    className="h-36 animate-pulse rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]"
                  />
                ))}
              </div>
            ) : realProjects.length > 0 ? (
              <div className="grid gap-4 sm:grid-cols-2">
                {realProjects.slice(0, 4).map((project) => {
                  const thumb = getFirstThumbInfo(project);
                  return (
                    <div
                      key={project.id}
                      className="flex flex-col justify-between overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)]"
                    >
                      {/* Thumbnail Strip */}
                      <div className="relative flex h-24 items-center justify-between border-b border-[var(--border)] bg-[#090a0f] px-3.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-[#232738] bg-[#12141b] text-[#818cf8]">
                            <Film className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-mono text-[11px] text-slate-300">
                              {thumb.filename}
                            </p>
                            <p className="font-mono text-[10px] text-[var(--muted-foreground)]">
                              {thumb.clipCount} clip{thumb.clipCount === 1 ? "" : "s"} • {thumb.durationSec}s
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant={
                            project.status === "ready" || project.status === "completed"
                              ? "success"
                              : project.status === "processing"
                                ? "default"
                                : "outline"
                          }
                        >
                          {project.status}
                        </Badge>
                      </div>

                      <div className="space-y-3 p-3.5">
                        <div>
                          <p className="truncate text-sm font-semibold">{project.title}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-[var(--muted-foreground)]">
                            {project.editing_style} • {project.aspect_ratio} • {project.export_resolution} @ {project.fps} FPS
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button asChild variant="gradient" size="sm" className="flex-1">
                            <Link href={ROUTES.app.projectAnalysis(project.id)}>
                              <Wand2 className="h-3.5 w-3.5" />
                              AI Auto-Edit
                            </Link>
                          </Button>
                          <Button asChild variant="outline" size="sm">
                            <Link href={ROUTES.app.editor(project.id)}>
                              Manual Editor
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-8 text-center">
                <Film className="h-7 w-7 text-[var(--muted-foreground)]" />
                <p className="mt-3 text-sm font-medium">No projects in this workspace yet</p>
                <p className="mt-1 max-w-md text-xs text-[var(--muted-foreground)]">
                  Upload your raw clips and describe your edit to launch automated scene analysis, transcription, and Qwen timeline assembly.
                </p>
                <Button asChild variant="gradient" size="sm" className="mt-4">
                  <Link href={ROUTES.app.newProject}>
                    <PlusSquare className="h-4 w-4" />
                    Create New AI Project
                  </Link>
                </Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between border-b border-[var(--border)] pb-4">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <UploadCloud className="h-4 w-4 text-[#818cf8]" />
              Recent Exports
            </CardTitle>
            <Link
              href={ROUTES.app.exports}
              className="text-xs font-medium text-[#818cf8] hover:underline"
            >
              Export History
            </Link>
          </CardHeader>
          <CardContent className="space-y-3 pt-4">
            {realRenders.length > 0 ? (
              realRenders.slice(0, 4).map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-mono text-xs font-semibold">
                      Master {job.id.slice(0, 8)}
                    </p>
                    <Badge
                      variant={
                        job.status === "completed"
                          ? "success"
                          : job.status === "failed" || job.status === "cancelled"
                            ? "danger"
                            : "default"
                      }
                    >
                      {job.status}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--muted-foreground)]">
                    <span>
                      {job.aspect_ratio} • {job.resolution} @ {job.fps}fps
                      {job.video_codec ? ` • ${job.video_codec}` : ""}
                    </span>
                    <span>{job.progress}%</span>
                  </div>
                  {job.status === "completed" && job.output_key ? (
                    <div className="mt-2.5 flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 flex-1 text-[11px]"
                        onClick={() => void handleDownloadExport(job.id)}
                      >
                        <Download className="h-3 w-3" />
                        Download MP4
                      </Button>
                      <Button asChild variant="ghost" size="sm" className="h-7 text-[11px]">
                        <Link href={ROUTES.app.editor(job.project_id)}>Open</Link>
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-6 text-center text-xs text-[var(--muted-foreground)]">
                No MP4 renders completed yet. Generate an AI video or export from the studio editor.
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Quick Access to AI Tools */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-[var(--foreground)]">
            Quick Access — AI Production Engines
          </h2>
          <Link
            href={ROUTES.app.aiTools}
            className="text-xs font-medium text-[#818cf8] hover:underline"
          >
            Open AI Tools Hub
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {AI_TOOL_CARDS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link
                key={tool.title}
                href={tool.href}
                className="group rounded-lg border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[#4b4dff]/60 hover:bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--brand-tint)] text-[#818cf8]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[var(--muted-foreground)] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>
                <p className="mt-3 text-sm font-semibold">{tool.title}</p>
                <p className="mt-0.5 font-mono text-[10px] uppercase tracking-wider text-[#818cf8]">
                  {tool.engine}
                </p>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--muted-foreground)]">
                  {tool.description}
                </p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
