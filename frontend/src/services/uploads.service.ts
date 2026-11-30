import { env } from "@/lib/env";
import { MultipartUploadController } from "@/lib/media/multipart-uploader";
import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";

export interface StorageStatus {
  connected: boolean;
  driver: string;
  detail: string;
}

export interface ProbedMediaMetadata {
  duration_seconds: number;
  width: number;
  height: number;
  fps: number;
  codec: string;
  has_audio: boolean;
  audio_channels: number;
  bitrate_kbps: number;
}

export interface UploadedMediaResult {
  object_key: string;
  filename: string;
  content_type: string;
  bytes_written: number;
  storage_driver: string;
  kind: "raw" | "reference";
  metadata: ProbedMediaMetadata | null;
}

export interface MediaAssetApiItem {
  object_key: string;
  filename: string;
  kind: "raw" | "reference" | string;
  bytes_written: number;
  storage_driver: string;
  storage_path: string;
  project_id: string | null;
  project_title: string | null;
  metadata: ProbedMediaMetadata | null;
  modified_at: string;
}

export interface MediaAssetListResponse {
  items: MediaAssetApiItem[];
  total: number;
}

export interface ReferenceAnalysisResult {
  object_key: string;
  aspect_ratio: "16:9" | "9:16" | "1:1" | "4:5";
  resolution: string;
  fps: number;
  duration_seconds: number;
  codec: string;
  has_audio: boolean;
  pacing_profile: string;
  recommended_style: string;
  notes: string[];
}

export interface UploadMediaOptions {
  file: File;
  kind: "raw" | "reference";
  token?: string | null;
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export const uploadsService = {
  getStorageStatus: (token?: string | null) =>
    apiClient.get<StorageStatus>(API_ENDPOINTS.uploads.storageStatus, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  listMedia: (token?: string | null) =>
    apiClient.get<MediaAssetListResponse>(API_ENDPOINTS.uploads.media, {
      token: token && token !== "dev-mock-token" ? token : undefined,
    }),

  uploadMediaFile: ({
    file,
    kind,
    token,
    onProgress,
    signal,
  }: UploadMediaOptions): Promise<UploadedMediaResult> => {
    // Automatically use 16 MB concurrent chunked multipart upload for files > 16 MB
    if (file.size > 16 * 1024 * 1024) {
      const controller = new MultipartUploadController({
        file,
        kind,
        token,
        concurrency: 3,
        onProgress: (ev) => onProgress?.(ev.percent),
      });
      if (signal) {
        signal.addEventListener("abort", () => void controller.cancel(), { once: true });
      }
      return controller.start().then((res) => ({
        object_key: res.object_key,
        filename: res.filename,
        content_type: file.type || "video/mp4",
        bytes_written: res.file_size_bytes,
        storage_driver: res.storage_driver,
        kind: res.kind,
        metadata: res.metadata,
      }));
    }

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const base = env.apiUrl.replace(/\/+$/, "");
      xhr.open("POST", `${base}${API_ENDPOINTS.uploads.media}?kind=${encodeURIComponent(kind)}`);
      xhr.withCredentials = true;

      if (token && token !== "dev-mock-token") {
        xhr.setRequestHeader("Authorization", `Bearer ${token}`);
      }

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          onProgress(Math.round((event.loaded / event.total) * 100));
        }
      };

      xhr.onload = () => {
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = JSON.parse(xhr.responseText);
        } catch {
          parsed = null;
        }

        if (xhr.status >= 200 && xhr.status < 300 && parsed) {
          resolve(parsed as unknown as UploadedMediaResult);
          return;
        }

        const detail =
          (parsed?.detail as string | undefined) ??
          ((parsed?.error as { message?: string } | undefined)?.message) ??
          `Upload failed with status ${xhr.status}`;
        reject(new Error(detail));
      };

      xhr.onerror = () => {
        reject(new Error("Upload failed: unable to reach GEN CUT AI storage endpoint."));
      };

      xhr.onabort = () => {
        reject(new Error("Upload canceled."));
      };

      if (signal) {
        if (signal.aborted) {
          xhr.abort();
          return;
        }
        signal.addEventListener("abort", () => xhr.abort(), { once: true });
      }

      const formData = new FormData();
      formData.append("file", file);
      xhr.send(formData);
    });
  },

  deleteMedia: (objectKey: string, token?: string | null) =>
    apiClient.delete<{ deleted: boolean }>(
      `${API_ENDPOINTS.uploads.media}?object_key=${encodeURIComponent(objectKey)}`,
      { token: token && token !== "dev-mock-token" ? token : undefined }
    ),

  analyzeReference: (objectKey: string, token?: string | null) =>
    apiClient.post<ReferenceAnalysisResult>(
      API_ENDPOINTS.uploads.analyzeReference,
      { object_key: objectKey },
      { token: token && token !== "dev-mock-token" ? token : undefined }
    ),

  getMediaFileUrl: (objectKey: string, token?: string | null) => {
    const base = env.apiUrl.replace(/\/+$/, "");
    const params = new URLSearchParams({ object_key: objectKey });
    if (token && token !== "dev-mock-token") {
      params.set("token", token);
    }
    return `${base}${API_ENDPOINTS.uploads.mediaFile}?${params.toString()}`;
  },
};
