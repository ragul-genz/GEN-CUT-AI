export const ALLOWED_VIDEO_EXTENSIONS = [
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".avi",
  ".m4v",
] as const;

export const MAX_VIDEO_SIZE_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB

export interface ClientVideoMetadata {
  durationSeconds: number;
  width: number;
  height: number;
  thumbnailDataUrl: string | null;
}

export function formatFileSize(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** idx;
  return `${value.toFixed(idx === 0 ? 0 : idx === 1 ? 1 : 2)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function validateVideoFile(
  file: File,
  existingKeys: Set<string> = new Set()
): string | null {
  if (file.size === 0) {
    return `"${file.name}" is empty (0 bytes).`;
  }
  if (file.size > MAX_VIDEO_SIZE_BYTES) {
    return `"${file.name}" exceeds the 10 GB maximum file size.`;
  }

  const lower = file.name.toLowerCase();
  const hasValidExt = ALLOWED_VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
  if (!hasValidExt) {
    return `"${file.name}" has an unsupported extension. Allowed: ${ALLOWED_VIDEO_EXTENSIONS.join(", ")}.`;
  }

  if (file.type && !file.type.startsWith("video/")) {
    return `"${file.name}" has invalid MIME type (${file.type}).`;
  }

  const dedupeKey = `${file.name}:${file.size}`;
  if (existingKeys.has(dedupeKey)) {
    return `"${file.name}" has already been added.`;
  }

  return null;
}

/**
 * Extract real browser video dimensions, duration, and a captured frame thumbnail.
 */
export function extractClientVideoMetadata(
  file: File
): Promise<ClientVideoMetadata> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve({ durationSeconds: 0, width: 0, height: 0, thumbnailDataUrl: null });
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;

    let settled = false;
    const finish = (meta: ClientVideoMetadata) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(objectUrl);
      resolve(meta);
    };

    const timer = setTimeout(() => {
      finish({ durationSeconds: 0, width: 0, height: 0, thumbnailDataUrl: null });
    }, 6000);

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) ? video.duration : 0;
      const seekTarget = duration > 0.5 ? Math.min(1, duration * 0.2) : 0;
      video.currentTime = seekTarget;
    };

    video.onseeked = () => {
      clearTimeout(timer);
      let thumb: string | null = null;
      try {
        if (video.videoWidth > 0 && video.videoHeight > 0) {
          const canvas = document.createElement("canvas");
          const scale = Math.min(1, 320 / video.videoWidth);
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            thumb = canvas.toDataURL("image/jpeg", 0.78);
          }
        }
      } catch {
        thumb = null;
      }

      finish({
        durationSeconds: Number.isFinite(video.duration) ? Number(video.duration.toFixed(2)) : 0,
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        thumbnailDataUrl: thumb,
      });
    };

    video.onerror = () => {
      clearTimeout(timer);
      finish({ durationSeconds: 0, width: 0, height: 0, thumbnailDataUrl: null });
    };

    video.src = objectUrl;
  });
}
