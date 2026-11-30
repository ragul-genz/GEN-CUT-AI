"use client";

import * as React from "react";
import { CheckCircle2, Cpu, Film, FolderOpen, HardDrive, RefreshCw, Server, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { env } from "@/lib/env";
import {
  desktopBridge,
  type DesktopSettings,
  type DesktopSystemInfo,
  type FfmpegStatus,
  type LocalProjectMetadata,
  type MediaProbeResult,
} from "@/lib/desktop/tauri-bridge";

export function DesktopSettingsPanel() {
  const [isDesktop, setIsDesktop] = React.useState(false);
  const [sysInfo, setSysInfo] = React.useState<DesktopSystemInfo | null>(null);
  const [settings, setSettings] = React.useState<DesktopSettings | null>(null);
  const [ffmpegStatus, setFfmpegStatus] = React.useState<FfmpegStatus | null>(null);
  const [localProjects, setLocalProjects] = React.useState<LocalProjectMetadata[]>([]);
  const [probeResult, setProbeResult] = React.useState<MediaProbeResult | null>(null);
  const [backendStatus, setBackendStatus] = React.useState<"checking" | "online" | "offline">("checking");
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);

  const refreshDesktopState = React.useCallback(async () => {
    const desktop = desktopBridge.isDesktop();
    setIsDesktop(desktop);

    try {
      const res = await fetch(`${env.apiUrl.replace(/\/+$/, "")}/health`, { cache: "no-store" });
      setBackendStatus(res.ok ? "online" : "offline");
    } catch {
      setBackendStatus("offline");
    }

    if (!desktop) return;
    try {
      const [info, cfg, ff, projs] = await Promise.all([
        desktopBridge.getSystemInfo(),
        desktopBridge.getSettings(),
        desktopBridge.verifyFfmpeg(),
        desktopBridge.listLocalProjects(),
      ]);
      setSysInfo(info);
      setSettings(cfg);
      setFfmpegStatus(ff);
      setLocalProjects(projs);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Failed to load desktop diagnostics.");
    }
  }, []);

  React.useEffect(() => {
    void Promise.resolve().then(() => refreshDesktopState());
  }, [refreshDesktopState]);

  async function handlePickStorageFolder() {
    if (!settings) return;
    const folder = await desktopBridge.pickFolder();
    if (!folder) return;
    const updated = await desktopBridge.saveSettings({ ...settings, media_storage_dir: folder });
    setSettings(updated);
    setStatusMessage(`Updated media storage folder to ${folder}`);
  }

  async function handleProbeSampleMedia() {
    setStatusMessage(null);
    const files = await desktopBridge.pickMediaFiles("video", false);
    if (files.length === 0) return;
    try {
      const probed = await desktopBridge.probeLocalMedia(files[0]);
      setProbeResult(probed);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "FFprobe failed.");
    }
  }

  async function handleCreateQuickLocalProject() {
    const created = await desktopBridge.createLocalProject({
      title: `Desktop Project ${new Date().toLocaleTimeString()}`,
      aspect_ratio: "16:9",
      resolution: "1080p",
      fps: 30,
      media_paths: probeResult ? [probeResult.file_path] : [],
    });
    const list = await desktopBridge.listLocalProjects();
    setLocalProjects(list);
    setStatusMessage(`Saved local project ${created.metadata.title}`);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[var(--brand-primary)]" />
            Desktop Runtime &amp; Native Diagnostics
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            {isDesktop
              ? "Running inside GEN CUT AI Windows Tauri v2 Desktop."
              : "Running in Web Browser mode (native Tauri FS/FFmpeg commands activate in desktop app)."}
          </p>
        </div>
        <Button type="button" size="sm" variant="outline" onClick={() => void refreshDesktopState()}>
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-xs">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Cloud API</span>
              <Badge variant={backendStatus === "online" ? "success" : "outline"}>
                <Server className="mr-1 h-3 w-3" />
                {backendStatus}
              </Badge>
            </div>
            <p className="mt-1.5 truncate font-mono text-[11px] text-slate-300">{env.apiUrl}</p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Native FFmpeg</span>
              {ffmpegStatus?.available ? (
                <Badge variant="success">
                  <CheckCircle2 className="mr-1 h-3 w-3" />
                  Ready
                </Badge>
              ) : (
                <Badge variant="outline">
                  <AlertTriangle className="mr-1 h-3 w-3" />
                  {isDesktop ? "Missing" : "Desktop Only"}
                </Badge>
              )}
            </div>
            <p className="mt-1.5 truncate font-mono text-[11px] text-slate-300">
              {ffmpegStatus?.ffmpeg_version ?? "Checked via Tauri Rust"}
            </p>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Hardware / App</span>
              <Badge variant="outline">{sysInfo ? `v${sysInfo.app_version}` : "Web"}</Badge>
            </div>
            <p className="mt-1.5 font-mono text-[11px] text-slate-300">
              {sysInfo ? `${sysInfo.os}/${sysInfo.arch} • ${sysInfo.cpu_cores} CPU cores` : "Browser host"}
            </p>
          </div>
        </div>

        {isDesktop && settings && sysInfo && (
          <>
            <div className="grid gap-2 rounded-lg border border-slate-800 bg-[#0B0D14] p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-200 flex items-center gap-1.5">
                    <HardDrive className="h-3.5 w-3.5 text-indigo-400" />
                    Media Storage Folder
                  </p>
                  <p className="font-mono text-[11px] text-slate-400">{settings.media_storage_dir}</p>
                </div>
                <Button type="button" size="sm" variant="secondary" onClick={() => void handlePickStorageFolder()}>
                  <FolderOpen className="mr-1.5 h-3.5 w-3.5" />
                  Choose Folder
                </Button>
              </div>
              <p className="font-mono text-[11px] text-slate-500">Cache: {sysInfo.cache_dir}</p>
              <p className="font-mono text-[11px] text-slate-500">Temp: {sysInfo.temp_dir}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => void handleProbeSampleMedia()}>
                <Film className="mr-1.5 h-3.5 w-3.5" />
                Probe Local Video (FFprobe)
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => void handleCreateQuickLocalProject()}>
                Save Local Project Snapshot ({localProjects.length})
              </Button>
            </div>

            {probeResult && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3 font-mono text-[11px] text-emerald-200">
                {probeResult.width}×{probeResult.height} @ {probeResult.fps} FPS • {probeResult.duration_seconds.toFixed(2)}s •{" "}
                {probeResult.video_codec ?? "unknown"}/{probeResult.audio_codec ?? "none"}
              </div>
            )}
          </>
        )}

        {statusMessage && (
          <p className="rounded border border-slate-800 bg-[#0B0D14] px-3 py-2 text-[11px] text-slate-300">
            {statusMessage}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
