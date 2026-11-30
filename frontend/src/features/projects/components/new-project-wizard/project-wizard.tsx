"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Film,
  Save,
} from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import { EDITING_TEMPLATES } from "@/lib/data/workspace-data";
import { formatDuration, formatFileSize } from "@/lib/media/video-validator";
import { projectsService } from "@/services/projects.service";
import { uploadsService } from "@/services/uploads.service";
import type { AspectRatio } from "@/types";
import { StepIndicator } from "./step-indicator";
import { StepRawUpload } from "./step-raw-upload";
import { StepReferenceVideo } from "./step-reference-video";
import {
  EDITING_STYLES,
  PROJECT_CATEGORIES,
  REQUIRED_EFFECTS_OPTIONS,
  type ProjectWizardState,
  type RawAssetEntry,
  type ReferenceAssetEntry,
} from "./types";
import { cn } from "@/lib/utils";

export function NewProjectWizard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { accessToken, user } = useAuth();

  const templateId = searchParams.get("template") ?? "";
  const template = EDITING_TEMPLATES.find((t) => t.id === templateId);

  const [step, setStep] = React.useState(1);
  const [maxVisited, setMaxVisited] = React.useState(1);
  const [stepError, setStepError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [storageConnected, setStorageConnected] = React.useState(false);
  const [storageMessage, setStorageMessage] = React.useState("Checking storage...");

  const [rawAssets, setRawAssets] = React.useState<RawAssetEntry[]>([]);
  const [referenceAsset, setReferenceAsset] =
    React.useState<ReferenceAssetEntry | null>(null);

  const [form, setForm] = React.useState<
    Omit<ProjectWizardState, "rawAssets" | "referenceAsset">
  >({
    title: template ? `${template.name} Sequence` : "",
    description: template ? template.summary : "",
    category: template?.category ?? "YouTube",
    prompt: "",
    preferences: {
      removeSilences: true,
      trimFillerWords: true,
      autoBrollPlacement: true,
      noiseRemoval: true,
    },
    requiredEffects: ["Crossfades & J-Cuts", "Audio De-Reverb & Ducking"],
    musicPreference: "Subtle Ambient Underscore (-22 dB)",
    subtitlePreference: "Clean Lower-Third Captions (English)",
    editingStyle: template?.category === "Reels / Shorts" ? "Reels" : "Cinematic",
    customStyleNotes: "",
    aspectRatio: template?.aspectRatio ?? "16:9",
    resolution: "1080p",
    fps: (template?.fps as 24 | 30 | 60) ?? 30,
  });

  React.useEffect(() => {
    let active = true;
    void uploadsService
      .getStorageStatus(accessToken)
      .then((res) => {
        if (active) {
          setStorageConnected(res.connected);
          setStorageMessage(res.detail);
        }
      })
      .catch((err) => {
        if (active) {
          setStorageConnected(false);
          setStorageMessage(
            err instanceof Error
              ? err.message
              : "Storage service unreachable or authentication required."
          );
        }
      });
    return () => {
      active = false;
    };
  }, [accessToken]);

  const uploadedRawAssets = rawAssets.filter((a) => a.status === "uploaded");
  const has4kSource = uploadedRawAssets.some(
    (a) => Math.max(a.width, a.height) >= 3840 || Math.min(a.width, a.height) >= 2160
  );
  const planAllows4k = (user?.planTier ?? "starter") !== "starter";
  const supports4k = has4kSource && planAllows4k;

  function validateCurrentStep(): string | null {
    if (step === 1) {
      if (form.title.trim().length < 2) {
        return "Enter a project name (at least 2 characters).";
      }
    }
    if (step === 2) {
      if (rawAssets.some((a) => a.status === "uploading")) {
        return "Wait for active RAW footage uploads to finish.";
      }
      if (uploadedRawAssets.length === 0) {
        return "Upload at least one validated RAW video file to connected storage before continuing.";
      }
    }
    if (step === 3 && referenceAsset?.status === "uploading") {
      return "Wait for the reference video upload to complete.";
    }
    if (step === 5 && form.editingStyle === "Custom" && !form.customStyleNotes.trim()) {
      return "Describe your custom editing style rules.";
    }
    return null;
  }

  function goNext() {
    const err = validateCurrentStep();
    if (err) {
      setStepError(err);
      return;
    }
    setStepError(null);
    const next = Math.min(7, step + 1);
    setStep(next);
    setMaxVisited((m) => Math.max(m, next));
  }

  function goBack() {
    setStepError(null);
    setStep((s) => Math.max(1, s - 1));
  }

  function toggleEffect(effect: string) {
    setForm((prev) => ({
      ...prev,
      requiredEffects: prev.requiredEffects.includes(effect)
        ? prev.requiredEffects.filter((e) => e !== effect)
        : [...prev.requiredEffects, effect],
    }));
  }

  async function handleCreateProject(
    destination: "editor" | "analysis" | "autostart" = "editor"
  ) {
    setStepError(null);
    if (uploadedRawAssets.length === 0) {
      setStepError("At least one uploaded RAW footage file is required.");
      return;
    }

    setSubmitting(true);
    try {
      const created = await projectsService.create(
        {
          title: form.title.trim(),
          description: form.description.trim() || undefined,
          category: form.category,
          editing_style: form.editingStyle,
          aspect_ratio: form.aspectRatio,
          export_resolution: supports4k ? form.resolution : form.resolution === "4K" ? "1080p" : form.resolution,
          fps: form.fps,
          raw_assets: uploadedRawAssets.map((a) => ({
            object_key: a.objectKey,
            filename: a.filename,
            size_bytes: a.sizeBytes,
            duration_seconds: a.durationSeconds,
            width: a.width,
            height: a.height,
            fps: a.fps,
            codec: a.codec,
            storage_driver: a.storageDriver,
          })),
          reference_asset:
            referenceAsset?.status === "uploaded" && referenceAsset.objectKey
              ? {
                  object_key: referenceAsset.objectKey,
                  filename: referenceAsset.filename,
                  size_bytes: referenceAsset.sizeBytes,
                  analysis: referenceAsset.analysis ?? null,
                }
              : null,
          instructions: {
            prompt: form.prompt.trim(),
            preferences: form.preferences,
            required_effects: form.requiredEffects,
            music_preference: form.musicPreference,
            subtitle_preference: form.subtitlePreference,
            custom_style_notes:
              form.editingStyle === "Custom" ? form.customStyleNotes.trim() : undefined,
          },
          export_settings: {
            aspect_ratio: form.aspectRatio,
            resolution: supports4k ? form.resolution : form.resolution === "4K" ? "1080p" : form.resolution,
            fps: form.fps,
          },
        },
        accessToken
      );

      router.push(
        destination === "autostart"
          ? `${ROUTES.app.projectAnalysis(created.id)}?autostart=1`
          : destination === "analysis"
            ? ROUTES.app.projectAnalysis(created.id)
            : ROUTES.app.editor(created.id)
      );
    } catch (err) {
      setStepError(
        err instanceof Error
          ? err.message
          : "Failed to save project. Ensure you are signed in to the backend."
      );
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Create New Project</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Step {step} of 7 — Configure source media, reference style, instructions, and export specs.
          </p>
        </div>
        <Badge variant="outline" className="font-mono">
          {uploadedRawAssets.length} RAW clip{uploadedRawAssets.length === 1 ? "" : "s"} stored
        </Badge>
      </div>

      <StepIndicator
        currentStep={step}
        maxVisitedStep={maxVisited}
        onSelectStep={(target) => {
          setStepError(null);
          setStep(target);
        }}
      />

      {stepError ? <AuthFormBanner variant="error" message={stepError} /> : null}

      {/* STEP 1: Project details */}
      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Project Details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Project Name
              </label>
              <Input
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., GEN Z Neural-X Product Launch Film"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Description
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Outline deliverables, target audience, or key sequence notes..."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm focus-visible:border-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-tint)]"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Category
              </label>
              <div className="flex flex-wrap gap-2">
                {PROJECT_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, category: cat }))}
                    className={cn(
                      "rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors",
                      form.category === cat
                        ? "border-[#0B0D14] bg-[#0B0D14] text-white"
                        : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                    )}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* STEP 2: RAW footage upload */}
      {step === 2 ? (
        <StepRawUpload
          assets={rawAssets}
          onChange={setRawAssets}
          storageConnected={storageConnected}
          storageMessage={storageMessage}
        />
      ) : null}

      {/* STEP 3: Reference video */}
      {step === 3 ? (
        <StepReferenceVideo
          reference={referenceAsset}
          onChange={setReferenceAsset}
          onApplyRecommendedStyle={(style, ratio) => {
            setForm((prev) => ({
              ...prev,
              editingStyle: style,
              aspectRatio: ratio,
            }));
          }}
        />
      ) : null}

      {/* STEP 4: Editing instructions */}
      {step === 4 ? (
        <Card>
          <CardHeader>
            <CardTitle>Editing Instructions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Natural Language Prompt
              </label>
              <textarea
                rows={4}
                value={form.prompt}
                onChange={(e) => setForm((prev) => ({ ...prev, prompt: e.target.value }))}
                placeholder="Create a professional cinematic travel video. Remove unwanted scenes, use smooth transitions, add Tamil subtitles, synchronize cuts with music and create an engaging final video."
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--input-bg)] px-3.5 py-2.5 text-sm text-[var(--foreground)] focus-visible:border-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-tint)]"
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  "Create a professional cinematic travel video, remove unwanted pauses, add Tamil subtitles, and match smooth transitions.",
                  "Find the best highlights and create an engaging 30-second vertical Reel with captions.",
                  "Clean up pauses, normalize voice clarity, and produce a crisp YouTube edit.",
                ].map((samplePrompt) => (
                  <button
                    key={samplePrompt}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, prompt: samplePrompt }))}
                    className="rounded-md border border-[var(--border)] bg-[var(--surface-subtle)] px-2.5 py-1 text-[11px] text-[var(--muted-foreground)] transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--foreground)]"
                  >
                    {samplePrompt.slice(0, 56)}...
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Editing Preferences
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { key: "removeSilences" as const, label: "Remove dead-air silences" },
                  { key: "trimFillerWords" as const, label: "Trim filler words & false starts" },
                  { key: "autoBrollPlacement" as const, label: "Auto B-roll cutaway placement" },
                  { key: "noiseRemoval" as const, label: "Dialogue noise removal (-14 LUFS)" },
                ].map((pref) => (
                  <label
                    key={pref.key}
                    className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border)] p-3 text-xs font-medium"
                  >
                    <span>{pref.label}</span>
                    <input
                      type="checkbox"
                      checked={form.preferences[pref.key]}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          preferences: {
                            ...prev.preferences,
                            [pref.key]: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[var(--brand-primary)]"
                    />
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Required Effects
              </label>
              <div className="flex flex-wrap gap-2">
                {REQUIRED_EFFECTS_OPTIONS.map((effect) => {
                  const active = form.requiredEffects.includes(effect);
                  return (
                    <button
                      key={effect}
                      type="button"
                      onClick={() => toggleEffect(effect)}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors",
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                          : "border-[var(--border)] text-[var(--muted-foreground)]"
                      )}
                    >
                      {effect}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Music Preferences
                </label>
                <select
                  value={form.musicPreference}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, musicPreference: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option>Subtle Ambient Underscore (-22 dB)</option>
                  <option>Upbeat Electronic Pulse (Ducking On)</option>
                  <option>Cinematic Orchestral Build</option>
                  <option>No Background Music (Dialogue Only)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Subtitle Preferences
                </label>
                <select
                  value={form.subtitlePreference}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, subtitlePreference: e.target.value }))
                  }
                  className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
                >
                  <option>Clean Lower-Third Captions (English)</option>
                  <option>Clean Lower-Third Captions (Tamil)</option>
                  <option>Auto-Detect Bilingual Captions (EN / TA)</option>
                  <option>Dynamic Shortform Word Highlight</option>
                  <option>Sidecar SRT Track Only</option>
                  <option>No Subtitles</option>
                </select>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* STEP 5: Editing style */}
      {step === 5 ? (
        <Card>
          <CardHeader>
            <CardTitle>Editing Style</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {EDITING_STYLES.map((style) => {
                const active = form.editingStyle === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, editingStyle: style.id }))}
                    className={cn(
                      "rounded-xl border p-3.5 text-left transition-colors",
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-tint)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-subtle)]"
                    )}
                  >
                    <p
                      className={cn(
                        "text-sm font-semibold",
                        active ? "text-[var(--brand-primary)]" : "text-[var(--foreground)]"
                      )}
                    >
                      {style.id}
                    </p>
                    <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted-foreground)]">
                      {style.summary}
                    </p>
                  </button>
                );
              })}
            </div>

            {form.editingStyle === "Custom" ? (
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Custom Editing Style Specification
                </label>
                <textarea
                  rows={3}
                  value={form.customStyleNotes}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, customStyleNotes: e.target.value }))
                  }
                  placeholder="Specify target cut duration, LUT tone, transition rules..."
                  className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm focus-visible:border-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-tint)]"
                />
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* STEP 6: Export settings */}
      {step === 6 ? (
        <Card>
          <CardHeader>
            <CardTitle>Export Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Aspect Ratio
              </label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {(["9:16", "16:9", "1:1", "4:5"] as AspectRatio[]).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, aspectRatio: ratio }))}
                    className={cn(
                      "rounded-xl border py-3 font-mono text-sm font-semibold transition-colors",
                      form.aspectRatio === ratio
                        ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                        : "border-[var(--border)] text-[var(--muted-foreground)]"
                    )}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Output Resolution
                </label>
                <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                  {supports4k
                    ? "4K unlocked (4K source + active plan)"
                    : "4K requires >= 2160p source footage & Creator/Studio plan"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                {(["720p", "1080p", "4K"] as const).map((res) => {
                  const disabled = res === "4K" && !supports4k;
                  return (
                    <button
                      key={res}
                      type="button"
                      disabled={disabled}
                      onClick={() => setForm((prev) => ({ ...prev, resolution: res }))}
                      className={cn(
                        "rounded-xl border py-3 font-mono text-sm font-semibold transition-colors",
                        form.resolution === res && !disabled
                          ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                          : "border-[var(--border)] text-[var(--muted-foreground)]",
                        disabled && "cursor-not-allowed opacity-45"
                      )}
                    >
                      {res}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Frame Rate
              </label>
              <div className="grid grid-cols-3 gap-3">
                {([24, 30, 60] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, fps: rate }))}
                    className={cn(
                      "rounded-xl border py-3 font-mono text-sm font-semibold transition-colors",
                      form.fps === rate
                        ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                        : "border-[var(--border)] text-[var(--muted-foreground)]"
                    )}
                  >
                    {rate} FPS
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* STEP 7: Final confirmation */}
      {step === 7 ? (
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--success)]" />
                Final Project Confirmation
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <div className="space-y-3 text-xs">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
                  Project & Style
                </p>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-1.5">
                  <p className="text-sm font-bold">{form.title}</p>
                  <p className="text-[var(--muted-foreground)]">
                    {form.description || "No description provided."}
                  </p>
                  <p className="font-mono text-[11px]">
                    Category: {form.category} • Style: {form.editingStyle}
                  </p>
                </div>

                <p className="pt-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
                  Export & Instructions
                </p>
                <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-1.5">
                  <p className="font-mono font-semibold">
                    {form.aspectRatio} • {supports4k ? form.resolution : form.resolution === "4K" ? "1080p" : form.resolution} • {form.fps} FPS
                  </p>
                  <p>Music: {form.musicPreference}</p>
                  <p>Subtitles: {form.subtitlePreference}</p>
                  <p>Effects: {form.requiredEffects.join(", ") || "None"}</p>
                  {form.prompt ? (
                    <p className="border-t border-[var(--border)] pt-2 text-[var(--muted-foreground)]">
                      Prompt: “{form.prompt}”
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
                  Uploaded Assets ({uploadedRawAssets.length} RAW{referenceAsset?.status === "uploaded" ? " + 1 Reference" : ""})
                </p>
                <div className="space-y-2.5">
                  {uploadedRawAssets.map((asset) => (
                    <div
                      key={asset.localId}
                      className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5"
                    >
                      <div className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden rounded bg-[#0B0D14]">
                        {asset.thumbnailDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={asset.thumbnailDataUrl}
                            alt={asset.filename}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <Film className="h-4 w-4 text-slate-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-mono font-semibold">{asset.filename}</p>
                        <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                          {asset.width}×{asset.height} • {formatDuration(asset.durationSeconds)} • {formatFileSize(asset.sizeBytes)}
                        </p>
                      </div>
                    </div>
                  ))}

                  {referenceAsset?.status === "uploaded" ? (
                    <div className="rounded-lg border border-[var(--brand-primary)]/40 bg-[var(--brand-tint)] p-3">
                      <p className="font-mono font-semibold text-[var(--brand-primary)]">
                        Reference: {referenceAsset.filename}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--muted-foreground)]">
                        {referenceAsset.analysis
                          ? `${referenceAsset.analysis.pacing_profile} (${referenceAsset.analysis.resolution})`
                          : "Stored and ready"}
                      </p>
                    </div>
                  ) : null}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Wizard Navigation Bar */}
      <div className="flex items-center justify-between border-t border-[var(--border)] pt-5">
        <Button
          type="button"
          variant="outline"
          onClick={goBack}
          disabled={step === 1 || submitting}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </Button>

        {step < 7 ? (
          <Button type="button" onClick={goNext}>
            Continue
            <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={submitting}
              onClick={() => void handleCreateProject("analysis")}
            >
              Save &amp; Run Analysis
            </Button>
            <Button
              type="button"
              variant="outline"
              size="lg"
              disabled={submitting}
              onClick={() => void handleCreateProject("editor")}
            >
              <Save className="h-4 w-4" />
              {submitting ? "Saving Project..." : "Create & Save Project"}
            </Button>
            <Button
              type="button"
              variant="gradient"
              size="lg"
              disabled={submitting}
              onClick={() => void handleCreateProject("autostart")}
            >
              {submitting ? "Launching AI..." : "Generate My Video"}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
