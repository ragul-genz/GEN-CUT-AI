"use client";

import * as React from "react";
import { Activity, RefreshCw, SlidersHorizontal, UploadCloud } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { formatFileSize, validateVideoFile } from "@/lib/media/video-validator";
import { uploadsService } from "@/services/uploads.service";
import type { ReferenceAssetEntry } from "./types";

interface StepReferenceVideoProps {
  reference: ReferenceAssetEntry | null;
  onChange: React.Dispatch<React.SetStateAction<ReferenceAssetEntry | null>>;
  onApplyRecommendedStyle?: (style: string, aspectRatio: "16:9" | "9:16" | "1:1" | "4:5") => void;
}

export function StepReferenceVideo({
  reference,
  onChange,
  onApplyRecommendedStyle,
}: StepReferenceVideoProps) {
  const { accessToken } = useAuth();
  const [validationError, setValidationError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  async function handleFileSelect(file: File) {
    setValidationError(null);
    const err = validateVideoFile(file);
    if (err) {
      setValidationError(err);
      return;
    }

    if (reference?.previewUrl) {
      URL.revokeObjectURL(reference.previewUrl);
    }
    if (reference?.objectKey) {
      void uploadsService.deleteMedia(reference.objectKey, accessToken).catch(() => {});
    }

    const previewUrl = URL.createObjectURL(file);
    onChange({
      filename: file.name,
      sizeBytes: file.size,
      previewUrl,
      progress: 0,
      status: "uploading",
      analysis: null,
      analyzing: false,
      analysisError: null,
    });

    try {
      const uploaded = await uploadsService.uploadMediaFile({
        file,
        kind: "reference",
        token: accessToken,
        onProgress: (percent) => {
          onChange((prev) => (prev ? { ...prev, progress: percent } : prev));
        },
      });

      onChange((prev) =>
        prev
          ? {
              ...prev,
              progress: 100,
              status: "uploaded",
              objectKey: uploaded.object_key,
            }
          : prev
      );
    } catch (uploadErr) {
      const msg = uploadErr instanceof Error ? uploadErr.message : "Reference upload failed.";
      onChange((prev) =>
        prev
          ? {
              ...prev,
              status: "error",
              errorMessage: msg,
            }
          : prev
      );
    }
  }

  async function handleAnalyze() {
    if (!reference?.objectKey) return;
    onChange((prev) => (prev ? { ...prev, analyzing: true, analysisError: null } : prev));

    try {
      const analysis = await uploadsService.analyzeReference(
        reference.objectKey,
        accessToken
      );
      onChange((prev) =>
        prev ? { ...prev, analyzing: false, analysis } : prev
      );
      onApplyRecommendedStyle?.(analysis.recommended_style, analysis.aspect_ratio);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unable to inspect reference video.";
      onChange((prev) =>
        prev ? { ...prev, analyzing: false, analysisError: msg } : prev
      );
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Reference Video (Optional)</CardTitle>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">
              Upload a benchmark video, preview playback, and inspect its framing & pacing profile with FFprobe.
            </p>
          </div>
          {reference ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Replace Reference
            </Button>
          ) : null}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {validationError ? (
          <AuthFormBanner variant="error" message={validationError} />
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              void handleFileSelect(file);
              e.target.value = "";
            }
          }}
          className="hidden"
        />

        {!reference ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--surface-subtle)] p-10 text-center transition-colors hover:border-[var(--brand-primary)]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--brand-primary)] shadow-card">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold">Upload Reference Video</p>
              <p className="font-mono text-xs text-[var(--muted-foreground)]">
                MP4, MOV, WebM • Used for pacing, aspect ratio, and style inspection
              </p>
            </div>
          </button>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            {/* Preview Player */}
            <div className="space-y-3">
              <div className="overflow-hidden rounded-xl border border-[#222638] bg-black">
                <video
                  controls
                  src={reference.previewUrl}
                  className="aspect-video w-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono font-semibold">{reference.filename}</span>
                <span className="font-mono text-[var(--muted-foreground)]">
                  {formatFileSize(reference.sizeBytes)}
                </span>
              </div>

              {reference.status === "uploading" ? (
                <div className="space-y-1">
                  <div className="flex justify-between font-mono text-[10px]">
                    <span>Uploading reference</span>
                    <span>{reference.progress}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                    <div
                      className="h-full bg-[var(--brand-primary)] transition-all"
                      style={{ width: `${reference.progress}%` }}
                    />
                  </div>
                </div>
              ) : reference.status === "error" ? (
                <AuthFormBanner
                  variant="error"
                  message={reference.errorMessage ?? "Reference upload failed."}
                />
              ) : null}
            </div>

            {/* Reference Style Analysis */}
            <div className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  Reference Style Analysis
                </span>
                <Badge variant={reference.analysis ? "success" : "outline"}>
                  {reference.analysis ? "Analyzed" : "Ready"}
                </Badge>
              </div>

              {reference.analysisError ? (
                <AuthFormBanner variant="error" message={reference.analysisError} />
              ) : null}

              {reference.analysis ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                      <p className="text-[10px] text-[var(--muted-foreground)]">Pacing Profile</p>
                      <p className="mt-0.5 font-semibold">{reference.analysis.pacing_profile}</p>
                    </div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                      <p className="text-[10px] text-[var(--muted-foreground)]">Detected Style</p>
                      <p className="mt-0.5 font-semibold text-[var(--brand-primary)]">
                        {reference.analysis.recommended_style}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                      <p className="text-[10px] text-[var(--muted-foreground)]">Resolution</p>
                      <p className="mt-0.5 font-mono font-semibold">
                        {reference.analysis.resolution} ({reference.analysis.aspect_ratio})
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                      <p className="text-[10px] text-[var(--muted-foreground)]">Frame Rate</p>
                      <p className="mt-0.5 font-mono font-semibold">
                        {reference.analysis.fps} fps
                      </p>
                    </div>
                  </div>

                  <ul className="space-y-1 text-[11px] text-[var(--muted-foreground)]">
                    {reference.analysis.notes.map((note) => (
                      <li key={note}>• {note}</li>
                    ))}
                  </ul>
                </div>
              ) : (
                <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                  Run FFprobe stream inspection on your uploaded reference video to detect aspect ratio, frame rate, audio channels, and recommended style.
                </p>
              )}

              <Button
                type="button"
                variant="default"
                size="sm"
                className="w-full"
                disabled={reference.status !== "uploaded" || reference.analyzing}
                onClick={() => void handleAnalyze()}
              >
                <Activity className="h-3.5 w-3.5" />
                {reference.analyzing ? "Analyzing with FFprobe..." : "Analyse Reference Style"}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
