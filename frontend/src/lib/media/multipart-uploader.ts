import { env } from "@/lib/env";
import { apiClient } from "@/services/api-client";
import { API_ENDPOINTS } from "@/services/endpoints";
import type { ProbedMediaMetadata } from "@/services/uploads.service";

export const MAX_VIDEO_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024; // 10 GB
export const DEFAULT_CHUNK_SIZE_BYTES = 16 * 1024 * 1024; // 16 MB
export const DEFAULT_CONCURRENCY = 3;

export interface MultipartInitResponse {
  session_id: string;
  upload_id: string;
  object_key: string;
  storage_driver: string;
  chunk_size_bytes: number;
  total_parts: number;
}

export interface MultipartPartUrlResponse {
  part_number: number;
  url: string;
  method: string;
  direct_to_r2: boolean;
  expires_in: number;
}

export interface MultipartCompleteResponse {
  asset_id: string;
  object_key: string;
  filename: string;
  file_size_bytes: number;
  storage_driver: string;
  kind: "raw" | "reference";
  processing_status: string;
  celery_task_id: string | null;
  metadata: ProbedMediaMetadata | null;
}

export interface MultipartProgressEvent {
  percent: number;
  uploadedBytes: number;
  totalBytes: number;
  completedParts: number;
  totalParts: number;
  state: "uploading" | "paused" | "completing" | "completed" | "cancelled" | "failed";
}

interface UploadedPartRecord {
  part_number: number;
  etag: string;
  size_bytes: number;
}

export class MultipartUploadController {
  private readonly file: File;
  private readonly kind: "raw" | "reference";
  private readonly projectId?: string;
  private readonly token?: string | null;
  private readonly concurrency: number;
  private readonly onProgress?: (ev: MultipartProgressEvent) => void;

  private session: MultipartInitResponse | null = null;
  private paused = false;
  private cancelled = false;
  private completedParts = new Map<number, UploadedPartRecord>();
  private inFlightBytes = new Map<number, number>();
  private activeXhrs = new Set<XMLHttpRequest>();
  private pauseWaiters: Array<() => void> = [];

  constructor(options: {
    file: File;
    kind: "raw" | "reference";
    projectId?: string;
    token?: string | null;
    concurrency?: number;
    onProgress?: (ev: MultipartProgressEvent) => void;
  }) {
    this.file = options.file;
    this.kind = options.kind;
    this.projectId = options.projectId;
    this.token = options.token;
    this.concurrency = Math.min(4, Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY));
    this.onProgress = options.onProgress;
  }

  private authToken(): string | undefined {
    return this.token && this.token !== "dev-mock-token" ? this.token : undefined;
  }

  private emitProgress(state: MultipartProgressEvent["state"]): void {
    if (!this.onProgress || !this.session) return;
    let bytesDone = 0;
    for (const p of this.completedParts.values()) bytesDone += p.size_bytes;
    for (const b of this.inFlightBytes.values()) bytesDone += b;
    const clamped = Math.min(this.file.size, bytesDone);
    const percent = this.file.size > 0 ? Math.min(100, Math.round((clamped / this.file.size) * 100)) : 0;
    this.onProgress({
      percent,
      uploadedBytes: clamped,
      totalBytes: this.file.size,
      completedParts: this.completedParts.size,
      totalParts: this.session.total_parts,
      state,
    });
  }

  pause(): void {
    if (this.cancelled || this.paused) return;
    this.paused = true;
    for (const xhr of this.activeXhrs) {
      xhr.abort();
    }
    this.activeXhrs.clear();
    this.inFlightBytes.clear();
    this.emitProgress("paused");
  }

  resume(): void {
    if (this.cancelled || !this.paused) return;
    this.paused = false;
    const waiters = this.pauseWaiters.splice(0);
    for (const resolve of waiters) resolve();
    this.emitProgress("uploading");
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    this.paused = false;
    for (const xhr of this.activeXhrs) {
      xhr.abort();
    }
    this.activeXhrs.clear();
    const waiters = this.pauseWaiters.splice(0);
    for (const resolve of waiters) resolve();

    if (this.session) {
      await apiClient
        .post(
          API_ENDPOINTS.uploads.multipartAbort(this.session.session_id),
          {},
          { token: this.authToken() }
        )
        .catch(() => {});
    }
    this.emitProgress("cancelled");
  }

  private async waitIfPaused(): Promise<void> {
    while (this.paused && !this.cancelled) {
      await new Promise<void>((resolve) => {
        this.pauseWaiters.push(resolve);
      });
    }
  }

  private uploadSinglePart(
    partNumber: number,
    chunk: Blob,
    targetUrl: string,
    directToR2: boolean
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const resolvedUrl = directToR2
        ? targetUrl
        : targetUrl.startsWith("http")
          ? targetUrl
          : `${env.apiUrl.replace(/\/api\/v1\/?$/, "")}${targetUrl}`;

      xhr.open("PUT", resolvedUrl);
      if (!directToR2) {
        xhr.withCredentials = true;
        const tok = this.authToken();
        if (tok) xhr.setRequestHeader("Authorization", `Bearer ${tok}`);
      }

      this.activeXhrs.add(xhr);

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          this.inFlightBytes.set(partNumber, ev.loaded);
          this.emitProgress("uploading");
        }
      };

      xhr.onload = () => {
        this.activeXhrs.delete(xhr);
        this.inFlightBytes.delete(partNumber);
        if (xhr.status >= 200 && xhr.status < 300) {
          const headerEtag = xhr.getResponseHeader("ETag")?.replace(/"/g, "");
          if (headerEtag) {
            resolve(headerEtag);
            return;
          }
          try {
            const body = JSON.parse(xhr.responseText || "{}") as { etag?: string };
            if (body.etag) {
              resolve(body.etag);
              return;
            }
          } catch {
            // Fall through
          }
          resolve(`part_${partNumber}`);
          return;
        }
        reject(new Error(`Chunk ${partNumber} failed with HTTP ${xhr.status}`));
      };

      xhr.onerror = () => {
        this.activeXhrs.delete(xhr);
        this.inFlightBytes.delete(partNumber);
        reject(new Error(`Network error uploading chunk ${partNumber}`));
      };

      xhr.onabort = () => {
        this.activeXhrs.delete(xhr);
        this.inFlightBytes.delete(partNumber);
        reject(new Error(this.paused ? "PAUSED" : "ABORTED"));
      };

      xhr.send(chunk);
    });
  }

  private async uploadPartWithRetries(partNumber: number): Promise<void> {
    if (!this.session) throw new Error("Upload session not initialized.");
    const start = (partNumber - 1) * this.session.chunk_size_bytes;
    const end = Math.min(this.file.size, start + this.session.chunk_size_bytes);
    const chunk = this.file.slice(start, end);

    let attempts = 0;
    while (attempts < 3) {
      await this.waitIfPaused();
      if (this.cancelled) throw new Error("Upload cancelled.");

      try {
        const partInfo = await apiClient.get<MultipartPartUrlResponse>(
          API_ENDPOINTS.uploads.multipartPartUrl(this.session.session_id, partNumber),
          { token: this.authToken() }
        );
        const etag = await this.uploadSinglePart(
          partNumber,
          chunk,
          partInfo.url,
          partInfo.direct_to_r2
        );
        this.completedParts.set(partNumber, {
          part_number: partNumber,
          etag,
          size_bytes: chunk.size,
        });
        this.emitProgress("uploading");
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "";
        if (msg === "PAUSED") {
          continue;
        }
        if (this.cancelled || msg === "ABORTED") {
          throw new Error("Upload cancelled.");
        }
        attempts += 1;
        if (attempts >= 3) throw err;
        await new Promise((r) => setTimeout(r, 600 * attempts));
      }
    }
  }

  async start(): Promise<MultipartCompleteResponse> {
    if (this.file.size <= 0 || this.file.size > MAX_VIDEO_UPLOAD_BYTES) {
      throw new Error("Video size must be between 1 byte and 2 GB.");
    }

    this.session = await apiClient.post<MultipartInitResponse>(
      API_ENDPOINTS.uploads.multipartInit,
      {
        filename: this.file.name,
        content_type: this.file.type || "video/mp4",
        file_size_bytes: this.file.size,
        kind: this.kind,
        project_id: this.projectId,
      },
      { token: this.authToken() }
    );

    this.emitProgress("uploading");

    const pendingParts = Array.from({ length: this.session.total_parts }, (_, i) => i + 1).filter(
      (num) => !this.completedParts.has(num)
    );
    let cursor = 0;

    const worker = async () => {
      while (cursor < pendingParts.length) {
        await this.waitIfPaused();
        if (this.cancelled) throw new Error("Upload cancelled.");
        const idx = cursor++;
        if (idx >= pendingParts.length) return;
        const partNum = pendingParts[idx];
        await this.uploadPartWithRetries(partNum);
      }
    };

    try {
      await Promise.all(
        Array.from({ length: Math.min(this.concurrency, pendingParts.length) }, () => worker())
      );
      if (this.cancelled) throw new Error("Upload cancelled.");

      this.emitProgress("completing");
      const orderedParts = Array.from(this.completedParts.values()).sort(
        (a, b) => a.part_number - b.part_number
      );
      const completed = await apiClient.post<MultipartCompleteResponse>(
        API_ENDPOINTS.uploads.multipartComplete(this.session.session_id),
        { parts: orderedParts },
        { token: this.authToken() }
      );
      this.emitProgress("completed");
      return completed;
    } catch (err) {
      if (!this.cancelled) {
        this.emitProgress("failed");
      }
      throw err;
    }
  }
}
