export interface DesktopSettings {
  media_storage_dir: string;
  cache_dir: string;
  temp_dir: string;
  api_base_url: string;
  auto_save_interval_sec: number;
  theme: string;
}

export interface DesktopSystemInfo {
  app_name: string;
  app_version: string;
  os: string;
  arch: string;
  cpu_cores: number;
  projects_dir: string;
  cache_dir: string;
  temp_dir: string;
}

export interface LocalProjectMetadata {
  id: string;
  title: string;
  aspect_ratio: string;
  resolution: string;
  fps: number;
  created_at: number;
  updated_at: number;
  cloud_project_id?: string | null;
  media_paths: string[];
  missing_media_paths: string[];
  recovery_note?: string | null;
}

export interface LocalProjectDocument {
  metadata: LocalProjectMetadata;
  timeline_state: Record<string, unknown>;
}

export interface FfmpegStatus {
  available: boolean;
  ffmpeg_path?: string | null;
  ffprobe_path?: string | null;
  ffmpeg_version?: string | null;
  ffprobe_version?: string | null;
  error?: string | null;
}

export interface MediaProbeResult {
  file_path: string;
  format_name: string;
  duration_seconds: number;
  size_bytes: number;
  width: number;
  height: number;
  fps: number;
  video_codec?: string | null;
  audio_codec?: string | null;
  has_audio: boolean;
}

export function isTauriDesktop(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function toDesktopMediaUrl(filePath: string): Promise<string> {
  if (!isTauriDesktop()) return filePath;
  const { convertFileSrc } = await import("@tauri-apps/api/core");
  return convertFileSrc(filePath);
}

async function tauriInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauriDesktop()) {
    throw new Error("Tauri desktop runtime is not active in web browser mode.");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

const MEDIA_FILTERS: Record<"video" | "audio" | "image", { name: string; extensions: string[] }> = {
  video: { name: "Video Files", extensions: ["mp4", "mov", "mkv", "webm", "avi", "m4v"] },
  audio: { name: "Audio Files", extensions: ["mp3", "wav", "aac", "m4a", "ogg", "flac"] },
  image: { name: "Image Files", extensions: ["png", "jpg", "jpeg", "webp"] },
};

export const desktopBridge = {
  isDesktop: isTauriDesktop,

  async pickMediaFiles(kind: "video" | "audio" | "image", multiple = true): Promise<string[]> {
    if (!isTauriDesktop()) return [];
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      multiple,
      directory: false,
      filters: [MEDIA_FILTERS[kind]],
    });
    if (!selected) return [];
    return Array.isArray(selected) ? selected : [selected];
  },

  async pickFolder(): Promise<string | null> {
    if (!isTauriDesktop()) return null;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const selected = await open({
      multiple: false,
      directory: true,
    });
    return typeof selected === "string" ? selected : null;
  },

  createLocalProject: (params: {
    title: string;
    aspect_ratio: string;
    resolution: string;
    fps: number;
    media_paths: string[];
    cloud_project_id?: string | null;
  }) => tauriInvoke<LocalProjectDocument>("create_local_project", params),

  openLocalProject: (projectId: string) =>
    tauriInvoke<LocalProjectDocument>("open_local_project", { projectId }),

  saveLocalProject: (project: LocalProjectDocument) =>
    tauriInvoke<LocalProjectDocument>("save_local_project", { project }),

  listLocalProjects: () => tauriInvoke<LocalProjectMetadata[]>("list_local_projects"),

  getSettings: () => tauriInvoke<DesktopSettings>("get_desktop_settings"),

  saveSettings: (settings: DesktopSettings) =>
    tauriInvoke<DesktopSettings>("save_desktop_settings", { settings }),

  getSystemInfo: () => tauriInvoke<DesktopSystemInfo>("get_desktop_system_info"),

  verifyFfmpeg: () => tauriInvoke<FfmpegStatus>("verify_ffmpeg"),

  probeLocalMedia: (filePath: string) =>
    tauriInvoke<MediaProbeResult>("probe_local_media", { filePath }),
};
