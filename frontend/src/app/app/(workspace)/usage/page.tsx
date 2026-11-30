"use client";

import * as React from "react";
import Link from "next/link";
import { Activity, Film, Scissors } from "lucide-react";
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

export default function UsageAndCreditsPage() {
  const { user, accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [projects, setProjects] = React.useState<BackendProject[]>([]);
  const [renders, setRenders] = React.useState<Step9eRenderJobStatus[]>([]);
  const [aiJobs, setAiJobs] = React.useState<AiProcessingJob[]>([]);
  const [billingSummary, setBillingSummary] = React.useState<BillingOverview | null>(null);

  React.useEffect(() => {
    if (!isRealSession || !accessToken) return;
    let active = true;
    Promise.all([
      projectsService.list(accessToken).catch(() => []),
      renderEngineService.listHistory(undefined, accessToken).catch(() => []),
      aiEngineService.listJobs(undefined, accessToken).catch(() => []),
      billingService.getSummary(accessToken).catch(() => null),
    ]).then(([p, r, a, b]) => {
      if (!active) return;
      setProjects(p);
      setRenders(r);
      setAiJobs(a);
      setBillingSummary(b);
    });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken]);

  const totalIngestBytes = projects.reduce((sum, p) => {
    const raws = Array.isArray(p.raw_assets) ? p.raw_assets : [];
    return (
      sum +
      raws.reduce(
        (s, item) =>
          s + Number((item as Record<string, unknown>).bytes_written ?? (item as Record<string, unknown>).size_bytes ?? 0),
        0
      )
    );
  }, 0);
  const completedRenders = renders.filter((r) => r.status === "completed");
  const totalRenderedMins =
    Math.round(
      (completedRenders.reduce((sum, r) => sum + (r.rendered_duration_seconds || 0), 0) / 60) * 10
    ) / 10;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Usage &amp; Compute</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Live project storage, AI jobs, and rendered FFmpeg output telemetry.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={ROUTES.app.billing}>Plan &amp; Billing ({(user?.planTier ?? "starter").toUpperCase()})</Link>
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <Scissors className="h-4 w-4 text-[#818cf8]" />
              <span className="font-mono text-xs text-[var(--muted-foreground)]">LIVE</span>
            </div>
            <CardTitle className="pt-2 text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              AI Processing Jobs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-bold">{aiJobs.length}</p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Analysis, Whisper &amp; Qwen tasks executed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <Activity className="h-4 w-4 text-[#818cf8]" />
              <span className="font-mono text-xs text-[var(--muted-foreground)]">LIVE</span>
            </div>
            <CardTitle className="pt-2 text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Rendered MP4 Minutes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-bold">
              {totalRenderedMins}m{" "}
              <span className="text-xs font-normal text-[var(--muted-foreground)]">
                ({completedRenders.length} exports)
              </span>
            </p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              {billingSummary
                ? `Credits used this month: ${billingSummary.monthly_credits_used} • Available: ${billingSummary.balance.available_credits}`
                : "Sign in to view live credit metering"}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <Film className="h-4 w-4 text-[#818cf8]" />
              <span className="font-mono text-xs text-[var(--muted-foreground)]">LIVE</span>
            </div>
            <CardTitle className="pt-2 text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
              Uploaded RAW Footage
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-2xl font-bold">
              {(totalIngestBytes / (1024 * 1024)).toFixed(2)} MB
            </p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Across {projects.length} persisted project(s)
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Project Breakdown</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border)]">
          {projects.length > 0 ? (
            projects.map((p) => {
              const pRenders = renders.filter((r) => r.project_id === p.id && r.status === "completed");
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-medium">{p.title}</p>
                    <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {p.editing_style} • {p.aspect_ratio} • {p.export_resolution}
                    </p>
                  </div>
                  <div className="flex gap-6 font-mono text-xs text-[var(--muted-foreground)]">
                    <span>{Array.isArray(p.raw_assets) ? p.raw_assets.length : 0} clip(s)</span>
                    <span>{pRenders.length} export(s)</span>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="py-4 text-xs text-[var(--muted-foreground)]">
              {isRealSession
                ? "No projects recorded yet."
                : "Sign in to view real project usage metrics."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
