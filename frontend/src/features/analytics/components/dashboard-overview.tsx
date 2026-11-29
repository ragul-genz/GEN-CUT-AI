"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CheckCircle2,
  Clock,
  CreditCard,
  Film,
  FolderKanban,
  PlusSquare,
  Scissors,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import {
  EXPORT_HISTORY,
  INITIAL_NOTIFICATIONS,
  WORKSPACE_PROJECTS,
} from "@/lib/data/workspace-data";
import { aiEngineService, type AiProcessingJob } from "@/services/ai-engine.service";
import { projectsService, type BackendProject } from "@/services/projects.service";
import { renderEngineService, type Step9eRenderJobStatus } from "@/services/render-engine.service";

const WEEKLY_USAGE = [
  { day: "Mon", ingest: 24, render: 8 },
  { day: "Tue", ingest: 38, render: 14 },
  { day: "Wed", ingest: 18, render: 6 },
  { day: "Thu", ingest: 46, render: 19 },
  { day: "Fri", ingest: 32, render: 11 },
  { day: "Sat", ingest: 16, render: 4 },
  { day: "Sun", ingest: 12, render: 5 },
];

export function DashboardOverview() {
  const { user, accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [realProjects, setRealProjects] = React.useState<BackendProject[] | null>(null);
  const [realRenders, setRealRenders] = React.useState<Step9eRenderJobStatus[] | null>(null);
  const [realAiJobs, setRealAiJobs] = React.useState<AiProcessingJob[] | null>(null);

  React.useEffect(() => {
    if (!isRealSession || !accessToken) return;
    let active = true;
    Promise.all([
      projectsService.list(accessToken).catch(() => []),
      renderEngineService.listHistory(undefined, accessToken).catch(() => []),
      aiEngineService.listJobs(undefined, accessToken).catch(() => []),
    ]).then(([projs, renders, jobs]) => {
      if (!active) return;
      setRealProjects(projs);
      setRealRenders(renders);
      setRealAiJobs(jobs);
    });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken]);

  const usingRealData = isRealSession && realProjects !== null;

  const totalProjects = usingRealData ? realProjects.length : WORKSPACE_PROJECTS.length;
  const completedVideos = usingRealData
    ? (realRenders?.filter((r) => r.status === "completed").length ?? 0)
    : WORKSPACE_PROJECTS.filter((p) => p.status === "ready").length;
  const processingProjects = usingRealData
    ? (realRenders?.filter((r) => r.status === "queued" || r.status === "processing").length ?? 0) +
      (realAiJobs?.filter((j) => j.status === "queued" || j.status === "processing").length ?? 0)
    : WORKSPACE_PROJECTS.filter((p) => p.status === "processing").length;
  const availableCredits = 114;
  const totalCredits = 300;
  const unreadNotifications = INITIAL_NOTIFICATIONS.filter((n) => n.unread).length;

  const firstName = user?.fullName?.split(" ")[0] ?? "Creator";
  const planLabel = (user?.planTier ?? "starter").toUpperCase();
  const maxDailyUsage = Math.max(...WEEKLY_USAGE.map((d) => d.ingest + d.render));
  const primaryEditorHref = usingRealData
    ? realProjects[0]
      ? ROUTES.app.editor(realProjects[0].id)
      : ROUTES.app.newProject
    : ROUTES.app.editor("demo-project");

  return (
    <div className="space-y-8">
      {/* 1. Welcome Message + 2. New Project Button */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-card">
        <div className="space-y-1">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--brand-primary)]">
            GEN CUT AI STUDIO • {planLabel} WORKSPACE
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Welcome back, {firstName}.
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Every Frame. Perfectly Crafted. Manage your timelines, FFmpeg exports, and credit usage below.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button asChild variant="outline" size="sm">
            <Link href={primaryEditorHref}>
              <Scissors className="h-4 w-4" />
              Open AI Editor
            </Link>
          </Button>
          <Button asChild size="lg">
            <Link href={ROUTES.app.newProject}>
              <PlusSquare className="h-4 w-4" />
              New Project
            </Link>
          </Button>
        </div>
      </section>

      {/* 3. Total Projects | 4. Completed Videos | 5. Processing Projects | 6. Available Credits */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Total Projects
            </CardTitle>
            <FolderKanban className="h-4 w-4 text-[var(--brand-primary)]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{totalProjects}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Active sequences in workspace
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Completed Videos
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{completedVideos}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Ready for delivery & export
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Processing Projects
            </CardTitle>
            <Clock className="h-4 w-4 text-[var(--brand-secondary)]" />
          </CardHeader>
          <CardContent>
            <p className="text-2xl font-bold">{processingProjects}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Active Celery / FFmpeg queue
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Available Credits
            </CardTitle>
            <Zap className="h-4 w-4 text-[var(--brand-primary)]" />
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-2xl font-bold">
              {availableCredits}{" "}
              <span className="text-xs font-normal text-[var(--muted-foreground)]">
                / {totalCredits} mins
              </span>
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
              <div
                className="h-full bg-[var(--brand-primary)]"
                style={{ width: `${Math.round((availableCredits / totalCredits) * 100)}%` }}
              />
            </div>
          </CardContent>
        </Card>
      </section>

      {/* 7. Recent Projects & 8. Recent Exports */}
      <section className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <FolderKanban className="h-4 w-4 text-[var(--brand-primary)]" />
              Recent Projects
            </CardTitle>
            <Link
              href={ROUTES.app.projects}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              All projects <ArrowRight className="h-3 w-3" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border)]">
            {usingRealData ? (
              realProjects.length > 0 ? (
                realProjects.slice(0, 3).map((project) => (
                  <div
                    key={project.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold">{project.title}</p>
                      <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                        {project.aspect_ratio} • {project.fps} FPS • {project.export_resolution} •{" "}
                        {new Date(project.updated_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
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
                      <Button asChild variant="outline" size="sm">
                        <Link href={ROUTES.app.editor(project.id)}>
                          Edit
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="py-4 text-xs text-[var(--muted-foreground)]">
                  No projects created yet. Click New Project to upload video and start editing.
                </p>
              )
            ) : (
              WORKSPACE_PROJECTS.slice(0, 3).map((project) => (
                <div
                  key={project.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">{project.title}</p>
                    <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {project.aspectRatio} • {project.fps} FPS • {project.durationSeconds}s • {project.updatedAt}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={
                        project.status === "ready"
                          ? "success"
                          : project.status === "processing"
                            ? "default"
                            : "outline"
                      }
                    >
                      {project.status}
                    </Badge>
                    <Button asChild variant="outline" size="sm">
                      <Link href={ROUTES.app.editor(project.id)}>
                        Edit
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Film className="h-4 w-4 text-[var(--brand-primary)]" />
              Recent Exports
            </CardTitle>
            <Link
              href={ROUTES.app.exports}
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              Export history
            </Link>
          </CardHeader>
          <CardContent className="space-y-3">
            {usingRealData ? (
              realRenders && realRenders.length > 0 ? (
                realRenders.slice(0, 3).map((job) => (
                  <div
                    key={job.id}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-mono text-xs font-semibold">
                        Export {job.id.slice(0, 8)}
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
                        {job.aspect_ratio} • {job.resolution} @ {job.fps} FPS
                      </span>
                      <span>{job.progress}%</span>
                    </div>
                  </div>
                ))
              ) : (
                <p className="py-4 text-xs text-[var(--muted-foreground)]">
                  No MP4 exports rendered yet. Export any sequence from the AI Studio Editor.
                </p>
              )
            ) : (
              EXPORT_HISTORY.slice(0, 3).map((job) => (
                <div
                  key={job.id}
                  className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-xs font-semibold">{job.projectTitle}</p>
                    <Badge
                      variant={
                        job.status === "completed"
                          ? "success"
                          : job.status === "rendering"
                            ? "default"
                            : "danger"
                      }
                    >
                      {job.status}
                    </Badge>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--muted-foreground)]">
                    <span>{job.preset}</span>
                    <span>{job.progress}%</span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      {/* 9. Usage Chart | 10. Subscription Status | 11. Notifications */}
      <section className="grid gap-6 lg:grid-cols-3">
        {/* 9. Usage Chart */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">Usage Chart (7 Days)</CardTitle>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Ingest vs 4K render minutes
              </p>
            </div>
            <Link
              href={ROUTES.app.usage}
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              Details
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex h-36 items-end justify-between gap-2 border-b border-[var(--border)] pb-2 pt-4">
              {WEEKLY_USAGE.map((entry) => {
                const ingestHeight = Math.round((entry.ingest / maxDailyUsage) * 100);
                const renderHeight = Math.round((entry.render / maxDailyUsage) * 100);
                return (
                  <div
                    key={entry.day}
                    className="flex flex-1 flex-col items-center gap-1.5"
                    title={`${entry.day}: ${entry.ingest}m ingest, ${entry.render}m render`}
                  >
                    <div className="flex h-24 w-full items-end justify-center gap-1">
                      <div
                        className="w-2.5 rounded-t bg-[#0B0D14] dark:bg-slate-200"
                        style={{ height: `${Math.max(8, ingestHeight)}%` }}
                      />
                      <div
                        className="w-2.5 rounded-t bg-[var(--brand-primary)]"
                        style={{ height: `${Math.max(6, renderHeight)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-[var(--muted-foreground)]">
                      {entry.day}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--muted-foreground)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[#0B0D14]" />
                Ingest (186m)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-[var(--brand-primary)]" />
                4K Render (67m)
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 10. Subscription Status */}
        <Card className="flex flex-col justify-between">
          <CardHeader className="flex flex-row items-start justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <CreditCard className="h-4 w-4 text-[var(--brand-primary)]" />
                Subscription Status
              </CardTitle>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Billing cycle & quota status
              </p>
            </div>
            <Badge variant="success">Active</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <p className="font-mono text-xs uppercase text-[var(--brand-primary)]">
                {planLabel} TIER
              </p>
              <p className="mt-1 text-lg font-bold">$79 / month</p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Next renewal: Dec 28, 2026 • Priority FFmpeg queue enabled
              </p>
            </div>
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link href={ROUTES.app.billing}>Manage Subscription</Link>
            </Button>
          </CardContent>
        </Card>

        {/* 11. Notifications */}
        <Card className="flex flex-col justify-between">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="h-4 w-4 text-[var(--brand-primary)]" />
              Notifications
            </CardTitle>
            <Badge>{unreadNotifications} Unread</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {INITIAL_NOTIFICATIONS.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-2.5 last:border-0 last:pb-0"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold">{item.title}</p>
                  <p className="line-clamp-1 text-[11px] text-[var(--muted-foreground)]">
                    {item.detail}
                  </p>
                </div>
                {item.unread ? (
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--brand-primary)]" />
                ) : null}
              </div>
            ))}
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link href={ROUTES.app.notifications}>View All Notifications</Link>
            </Button>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
