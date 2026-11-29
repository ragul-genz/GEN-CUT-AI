"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { aiEngineService, type AiSystemStatusReport } from "@/services/ai-engine.service";

export function ClusterSystemStatus() {
  const [status, setStatus] = React.useState<AiSystemStatusReport | null>(null);
  const [loading, setLoading] = React.useState(false);

  const loadStatus = React.useCallback(() => {
    setLoading(true);
    aiEngineService
      .getSystemStatus()
      .then((res) => setStatus(res))
      .catch(() => setStatus(null))
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    let active = true;
    aiEngineService
      .getSystemStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card className="border-slate-800 bg-[#12141f] text-slate-100">
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CardTitle>Cluster Topology & AI Infrastructure</CardTitle>
          {status ? (
            <Badge variant={status.status === "healthy" ? "success" : "warning"}>
              {status.status === "healthy" ? "All Services Ready" : "Degraded / Setup Pending"}
            </Badge>
          ) : null}
        </div>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={loading}
          onClick={loadStatus}
          className="h-8 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
        >
          <RefreshCw className={loading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} />
          Refresh
        </Button>
      </CardHeader>

      <CardContent className="grid gap-3 text-sm text-slate-300 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">Ollama & Qwen Model</p>
            <Badge
              variant={
                status?.ollama.connected && status.ollama.model_available ? "success" : "warning"
              }
            >
              {status?.ollama.status ?? "checking"}
            </Badge>
          </div>
          <p className="font-mono text-xs font-semibold text-white">
            {status?.ollama.configured_model ?? "qwen2.5:7b"} (
            {status?.ollama.model_available ? "available" : "unavailable"})
          </p>
          <p className="text-[11px] text-slate-400">
            {status?.ollama.detail ?? "Checking Ollama endpoint..."}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">FFmpeg Engine</p>
            <Badge variant={status?.ffmpeg.installed ? "success" : "danger"}>
              {status?.ffmpeg.status ?? "checking"}
            </Badge>
          </div>
          <p className="truncate font-mono text-xs font-semibold text-white">
            {status?.ffmpeg.version ?? "FFmpeg CLI"}
          </p>
          <p className="text-[11px] text-slate-400">
            {status?.ffmpeg.ffprobe_installed ? "FFprobe stream inspector ready" : "FFprobe pending"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">Broker & State</p>
            <Badge variant={status?.redis.connected ? "success" : "danger"}>
              {status?.redis.status ?? "checking"}
            </Badge>
          </div>
          <p className="font-mono text-xs font-semibold text-white">
            Redis {status?.redis.version ?? ""} + PostgreSQL
          </p>
          <p className="text-[11px] text-slate-400">
            DB: {status?.database.status ?? "checking"} • {status?.redis.detail ?? ""}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-400">Celery Workers</p>
            <Badge variant={status?.celery_worker.active ? "success" : "warning"}>
              {status?.celery_worker.status ?? "checking"}
            </Badge>
          </div>
          <p className="font-mono text-xs font-semibold text-white">
            {status?.celery_worker.worker_count ?? 0} Active Node(s)
          </p>
          <p className="truncate text-[11px] text-slate-400">
            {status?.celery_worker.workers?.[0] ?? status?.celery_worker.detail ?? "Checking queue..."}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
