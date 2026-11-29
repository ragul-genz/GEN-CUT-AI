"use client";

import * as React from "react";
import { Check, Palette } from "lucide-react";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type WatermarkPosition = "Top-Left" | "Top-Right" | "Bottom-Right" | "Hidden";

export default function BrandKitPage() {
  const [primaryHex, setPrimaryHex] = React.useState("#4B4DFF");
  const [secondaryHex, setSecondaryHex] = React.useState("#6D3DFF");
  const [fontChoice, setFontChoice] = React.useState("Inter Geometric");
  const [lutPreset, setLutPreset] = React.useState("Rec.709 Studio Neutral");
  const [watermarkPos, setWatermarkPos] = React.useState<WatermarkPosition>("Top-Right");
  const [saved, setSaved] = React.useState(false);

  function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Brand Kit</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Standardize watermarks, caption typography, colors, and color LUTs across every export.
        </p>
      </div>

      <form onSubmit={handleSave} className="grid gap-6 lg:grid-cols-[1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-[var(--brand-primary)]" />
              Visual & Color Identity
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Primary Accent Hex
                </label>
                <div className="flex items-center gap-2">
                  <span
                    className="h-9 w-9 shrink-0 rounded-lg border border-[var(--border)]"
                    style={{ backgroundColor: primaryHex }}
                  />
                  <Input
                    value={primaryHex}
                    onChange={(e) => setPrimaryHex(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[var(--muted-foreground)]">
                  Secondary Accent Hex
                </label>
                <div className="flex items-center gap-2">
                  <span
                    className="h-9 w-9 shrink-0 rounded-lg border border-[var(--border)]"
                    style={{ backgroundColor: secondaryHex }}
                  />
                  <Input
                    value={secondaryHex}
                    onChange={(e) => setSecondaryHex(e.target.value)}
                    className="font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Caption & Lower-Third Typography
              </label>
              <div className="grid grid-cols-3 gap-2">
                {["Inter Geometric", "JetBrains Mono", "Editorial Sans"].map((font) => (
                  <button
                    key={font}
                    type="button"
                    onClick={() => setFontChoice(font)}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                      fontChoice === font
                        ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                        : "border-[var(--border)] text-[var(--muted-foreground)]"
                    )}
                  >
                    {font}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Default LUT Profile
              </label>
              <div className="grid grid-cols-2 gap-2">
                {["Rec.709 Studio Neutral", "Kodak 2383 Warm", "Crisp Commercial", "Monochrome Noir"].map(
                  (lut) => (
                    <button
                      key={lut}
                      type="button"
                      onClick={() => setLutPreset(lut)}
                      className={cn(
                        "rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors",
                        lutPreset === lut
                          ? "border-[var(--brand-primary)] bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                          : "border-[var(--border)] text-[var(--muted-foreground)]"
                      )}
                    >
                      {lut}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Watermark Placement
              </label>
              <div className="grid grid-cols-4 gap-2">
                {(["Top-Left", "Top-Right", "Bottom-Right", "Hidden"] as WatermarkPosition[]).map(
                  (pos) => (
                    <button
                      key={pos}
                      type="button"
                      onClick={() => setWatermarkPos(pos)}
                      className={cn(
                        "rounded-lg border py-2 text-xs font-medium transition-colors",
                        watermarkPos === pos
                          ? "border-[#0B0D14] bg-[#0B0D14] text-white"
                          : "border-[var(--border)] text-[var(--muted-foreground)]"
                      )}
                    >
                      {pos}
                    </button>
                  )
                )}
              </div>
            </div>

            <Button type="submit" className="w-full">
              {saved ? (
                <>
                  <Check className="h-4 w-4" />
                  Brand Kit Saved
                </>
              ) : (
                "Save Brand Kit Defaults"
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Live Frame Preview */}
        <Card className="border-[#222638] bg-[#090A0F] text-white">
          <CardHeader>
            <CardTitle className="text-sm text-slate-300">
              Live Overlay & Lower-Third Preview
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="relative flex aspect-video flex-col justify-between rounded-xl border border-[#222638] bg-[#06070B] p-5">
              <div
                className={cn(
                  "flex w-full",
                  watermarkPos === "Top-Right"
                    ? "justify-end"
                    : watermarkPos === "Top-Left"
                      ? "justify-start"
                      : "hidden"
                )}
              >
                <BrandMark surface="dark" size={28} />
              </div>

              <div className="mt-auto flex items-end justify-between">
                <div
                  className="rounded-lg border-l-4 bg-[#10121A]/90 px-4 py-2.5"
                  style={{ borderColor: primaryHex }}
                >
                  <p className="text-xs font-bold text-white">{fontChoice}</p>
                  <p className="font-mono text-[10px]" style={{ color: secondaryHex }}>
                    LUT: {lutPreset}
                  </p>
                </div>

                {watermarkPos === "Bottom-Right" ? (
                  <BrandMark surface="dark" size={28} />
                ) : null}
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
