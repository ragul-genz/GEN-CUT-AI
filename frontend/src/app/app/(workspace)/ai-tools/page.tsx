"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  Film,
  Languages,
  PlusSquare,
  Scissors,
  Server,
  Sparkles,
  Wand2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import { projectsService, type BackendProject } from "@/services/projects.service";
import {
  aiEngineService,
  type AiSystemStatusReport,
} from "@/services/ai-engine.service";

export default function AiToolsHubPage() {
  const { accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [infra, setInfra] = React.useState<AiSystemStatusReport | null>(null);
  const [projects, setProjects] = React.useState<BackendProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>("");

  React.useEffect(() => {
    let active = true;
    aiEngineService
      .getSystemStatus()
      .then((res) => {
        if (active) setInfra(res);
      })
      .catch(() => {});

    if (isRealSession && accessToken) {
      projectsService
        .list(accessToken)
        .then((rows) => {
          if (!active) return;
          setProjects(rows);
          if (rows[0]) setSelectedProjectId(rows[0].id);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken]);

  const targetAnalysisHref = selectedProjectId
    ? ROUTES.app.projectAnalysis(selectedProjectId)
    : ROUTES.app.newProject;
  const targetEditorHref = selectedProjectId
    ? ROUTES.app.editor(selectedProjectId)
    : ROUTES.app.newProject;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            AI Tools &amp; Engine Console
          </h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Launch real PySceneDetect, Faster-Whisper, Qwen Editing Brain, and FFmpeg workflows on your projects.
          </p>
        </div>

        <Button asChild variant="gradient" size="sm">
          <Link href={ROUTES.app.newProject}>
            <PlusSquare className="h-4 w-4" />
            New Auto-Edit Project
          </Link>
        </Button>
      </div>

      {/* Live Engine Readiness */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Server className="h-4 w-4 text-[#818cf8]" />
            Connected Production Workers
          </CardTitle>
          <Badge variant={infra?.status === "healthy" ? "success" : "warning"}>
            {infra?.status ?? "Probing..."}
          </Badge>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <p className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
              Ollama Models
            </p>
            <p className="mt-1 text-xs font-semibold">
              {infra?.ollama.installed_models?.length
                ? infra.ollama.installed_models.join(", ")
                : infra?.ollama.configured_model ?? "Checking..."}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-emerald-400">
              {infra?.ollama.status ?? "unknown"}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <p className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
              FFmpeg / FFprobe
            </p>
            <p className="mt-1 truncate text-xs font-semibold">
              {infra?.ffmpeg.installed ? "H.264 / AAC Ready" : "Not detected"}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
              {infra?.ffmpeg.binary ?? "ffmpeg"}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <p className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
              Celery Worker
            </p>
            <p className="mt-1 text-xs font-semibold">
              {infra?.celery_worker.worker_count ?? 0} Active Node(s)
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
              {infra?.celery_worker.status ?? "checking"}
            </p>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-3">
            <p className="font-mono text-[10px] uppercase text-[var(--muted-foreground)]">
              Redis &amp; PostgreSQL
            </p>
            <p className="mt-1 text-xs font-semibold">
              {infra?.redis.connected && infra?.database.connected ? "Connected" : "Checking"}
            </p>
            <p className="mt-0.5 font-mono text-[10px] text-[var(--muted-foreground)]">
              Broker + Persistent Store
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Target Project Selector */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
          <div className="space-y-1">
            <p className="text-sm font-semibold">Target Project Workspace</p>
            <p className="text-xs text-[var(--muted-foreground)]">
              Select a persisted project to run automated AI editing or open manual studio tools.
            </p>
          </div>
          {projects.length > 0 ? (
            <select
              aria-label="Target project"
              value={selectedProjectId}
              onChange={(e) => setSelectedProjectId(e.target.value)}
              className="h-9 min-w-[260px] rounded-md border border-[var(--border)] bg-[var(--input-bg)] px-3 text-xs text-[var(--foreground)]"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title} ({p.aspect_ratio} • {p.export_resolution})
                </option>
              ))}
            </select>
          ) : (
            <Button asChild variant="outline" size="sm">
              <Link href={ROUTES.app.newProject}>Create First Project</Link>
            </Button>
          )}
        </CardContent>
      </Card>

      {/* 4 Core AI Engines */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Wand2 className="h-4 w-4 text-[#818cf8]" />
              Automatic AI Video Director
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
            <p>
              Executes full 9-stage autonomous editing from natural language instructions: video ingest, scene cuts, speech transcript, Qwen timeline assembly, and MP4 export.
            </p>
            <Button asChild variant="gradient" size="sm">
              <Link href={targetAnalysisHref}>
                Launch Auto-Edit Pipeline
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-[#818cf8]" />
              Scene &amp; Quality Analysis (Step 9B)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
            <p>
              Runs PySceneDetect boundary detection, OpenCV frame sharpness/motion metrics, thumbnail strips, 16kHz WAV extraction, and 120-point audio waveforms.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href={targetEditorHref}>
                Open Scenes &amp; AI Engine
                <Film className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Languages className="h-4 w-4 text-[#818cf8]" />
              Speech, Silence &amp; Captions (Step 9C)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
            <p>
              Transcribes English, Tamil, and mixed speech with Faster-Whisper, detects/removes dead air via Silero VAD, and exports editable SRT/VTT subtitles.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href={targetEditorHref}>
                Open Captions Studio
                <Sparkles className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Cpu className="h-4 w-4 text-[#818cf8]" />
              Qwen Editing Brain &amp; Manual NLE (Steps 9D–9E)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-[var(--muted-foreground)]">
            <p>
              Prompts local Qwen2.5 + Qwen3-VL vision to find hooks, highlights, and 9:16 Shorts, apply timeline cuts with Undo/Redo, and render H.264/AAC MP4 exports.
            </p>
            <Button asChild variant="outline" size="sm">
              <Link href={targetEditorHref}>
                Open AI Timeline Editor
                <Scissors className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
