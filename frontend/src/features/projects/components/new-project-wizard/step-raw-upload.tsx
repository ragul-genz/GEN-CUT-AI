"use client";

import * as React from "react";
import { AlertCircle, CheckCircle2, Film, Trash2, UploadCloud } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  ALLOWED_VIDEO_EXTENSIONS,
  extractClientVideoMetadata,
  formatDuration,
  formatFileSize,
  validateVideoFile,
} from "@/lib/media/video-validator";
import { uploadsService } from "@/services/uploads.service";
import type { RawAssetEntry } from "./types";
import { cn } from "@/lib/utils";

interface StepRawUploadProps {
  assets: RawAssetEntry[];
  onChange: React.Dispatch<React.SetStateAction<RawAssetEntry[]>>;
  storageConnected: boolean;
  storageMessage: string;
}

export function StepRawUpload({
  assets,
  onChange,
  storageConnected,
  storageMessage,
}: StepRawUploadProps) {
  const { accessToken } = useAuth();
  const [dragActive, setDragActive] = React.useState(false);
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const abortMapRef = React.useRef<Map<string, AbortController>>(new Map());
  const idCounterRef = React.useRef(0);

  async function processFiles(fileList: FileList | File[]) {
    setValidationError(null);
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const existingKeys = new Set(assets.map((a) => `${a.filename}:${a.sizeBytes}`));

    for (const file of files) {
      const error = validateVideoFile(file, existingKeys);
      if (error) {
        setValidationError(error);
        continue;
      }
      existingKeys.add(`${file.name}:${file.size}`);

      idCounterRef.current += 1;
      const localId = `raw_${idCounterRef.current}`;
      const clientMeta = await extractClientVideoMetadata(file);

      const initialEntry: RawAssetEntry = {
        localId,
        filename: file.name,
        sizeBytes: file.size,
        durationSeconds: clientMeta.durationSeconds,
        width: clientMeta.width,
        height: clientMeta.height,
        fps: 0,
        codec: "Pending",
        thumbnailDataUrl: clientMeta.thumbnailDataUrl,
        progress: 0,
        status: "uploading",
      };

      onChange((prev) => [...prev, initialEntry]);

      const controller = new AbortController();
      abortMapRef.current.set(localId, controller);

      uploadsService
        .uploadMediaFile({
          file,
          kind: "raw",
          token: accessToken,
          signal: controller.signal,
          onProgress: (percent) => {
            onChange((prev) =>
              prev.map((item) =>
                item.localId === localId ? { ...item, progress: percent } : item
              )
            );
          },
        })
        .then((uploaded) => {
          abortMapRef.current.delete(localId);
          onChange((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    progress: 100,
                    status: "uploaded",
                    objectKey: uploaded.object_key,
                    storageDriver: uploaded.storage_driver,
                    durationSeconds:
                      uploaded.metadata?.duration_seconds || item.durationSeconds,
                    width: uploaded.metadata?.width || item.width,
                    height: uploaded.metadata?.height || item.height,
                    fps: uploaded.metadata?.fps || item.fps,
                    codec: uploaded.metadata?.codec || "video",
                  }
                : item
            )
          );
        })
        .catch((err: unknown) => {
          abortMapRef.current.delete(localId);
          const msg = err instanceof Error ? err.message : "Upload failed.";
          onChange((prev) =>
            prev.map((item) =>
              item.localId === localId
                ? {
                    ...item,
                    status: "error",
                    errorMessage: msg,
                  }
                : item
            )
          );
        });
    }
  }

  async function handleRemove(entry: RawAssetEntry) {
    const controller = abortMapRef.current.get(entry.localId);
    if (controller) {
      controller.abort();
      abortMapRef.current.delete(entry.localId);
    }

    if (entry.objectKey) {
      try {
        await uploadsService.deleteMedia(entry.objectKey, accessToken);
      } catch {
        // Ignore cleanup errors on already-removed files
      }
    }

    onChange((prev) => prev.filter((item) => item.localId !== entry.localId));
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Upload RAW Footage</CardTitle>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Drag and drop one or multiple video files. Real validation, thumbnail capture, and FFprobe inspection run on upload.
            </p>
          </div>
          <Badge variant={storageConnected ? "success" : "danger"}>
            {storageConnected ? `Storage: ${storageMessage}` : "Storage Disconnected"}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {!storageConnected ? (
          <AuthFormBanner
            variant="error"
            message={`Real storage connection required: ${storageMessage}. Sign in to an authenticated backend account and ensure storage is reachable before uploading.`}
          />
        ) : null}

        {validationError ? (
          <AuthFormBanner variant="error" message={validationError} />
        ) : null}

        {/* Drag & Drop Dropzone */}
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (e.dataTransfer.files) {
              void processFiles(e.dataTransfer.files);
            }
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-10 text-center transition-colors",
            dragActive
              ? "border-[var(--brand-primary)] bg-[var(--brand-tint)]"
              : "border-[var(--border)] bg-[var(--surface-subtle)] hover:border-[var(--brand-primary)]"
          )}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--brand-primary)] shadow-card">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              Drag & drop RAW video files here, or click to browse
            </p>
            <p className="font-mono text-xs text-[var(--muted-foreground)]">
              Multiple files supported • {ALLOWED_VIDEO_EXTENSIONS.join(", ")} • Max 2 GB each
            </p>
          </div>
          <input
            type="file"
            multiple
            accept="video/*"
            onChange={(e) => {
              if (e.target.files) {
                void processFiles(e.target.files);
                e.target.value = "";
              }
            }}
            className="hidden"
          />
        </label>

        {/* Uploaded / Validated Files List */}
        {assets.length > 0 ? (
          <div className="space-y-3">
            {assets.map((asset) => (
              <div
                key={asset.localId}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
              >
                <div className="flex items-center gap-3.5">
                  <div className="flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[var(--border)] bg-[#0B0D14]">
                    {asset.thumbnailDataUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={asset.thumbnailDataUrl}
                        alt={asset.filename}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Film className="h-5 w-5 text-slate-400" />
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-mono text-xs font-semibold">{asset.filename}</p>
                      {asset.status === "uploaded" ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--success)]" />
                      ) : asset.status === "error" ? (
                        <AlertCircle className="h-3.5 w-3.5 text-[var(--danger)]" />
                      ) : null}
                    </div>
                    <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                      {asset.width > 0 ? `${asset.width}×${asset.height}` : "Probing resolution"} •{" "}
                      {formatDuration(asset.durationSeconds)} • {formatFileSize(asset.sizeBytes)}
                      {asset.fps > 0 ? ` • ${asset.fps} fps (${asset.codec})` : ""}
                    </p>
                    {asset.status === "error" && asset.errorMessage ? (
                      <p className="text-xs font-medium text-[var(--danger)]">
                        {asset.errorMessage}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {asset.status === "uploading" ? (
                    <div className="w-28 space-y-1">
                      <div className="flex justify-between font-mono text-[10px]">
                        <span>Uploading</span>
                        <span>{asset.progress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                        <div
                          className="h-full bg-[var(--brand-primary)] transition-all"
                          style={{ width: `${asset.progress}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <Badge
                      variant={
                        asset.status === "uploaded"
                          ? "success"
                          : "danger"
                      }
                    >
                      {asset.status === "uploaded" ? "Stored" : "Failed"}
                    </Badge>
                  )}

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => void handleRemove(asset)}
                    aria-label={`Remove ${asset.filename}`}
                  >
                    <Trash2 className="h-4 w-4 text-[var(--muted-foreground)] hover:text-[var(--danger)]" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
