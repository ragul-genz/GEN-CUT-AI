import { Download } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { BrandMark } from "@/components/shared/brand-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BRAND } from "@/lib/constants/brand";

const PALETTE = [
  { name: "Neural Obsidian", hex: "#090A0F", role: "Core sphere & dark studio canvas" },
  { name: "Electric Blue", hex: "#4B4DFF", role: "Primary orbital ribbon & brand action" },
  { name: "Quantum Purple", hex: "#6D3DFF", role: "Secondary orbital ribbon & gradient" },
  { name: "Laser Cyan", hex: "#38BDF8", role: "Blade highlight & energy edge" },
  { name: "Luminous Violet", hex: "#A855F7", role: "Secondary orbital glow" },
];

const DOWNLOADS = [
  { label: "Full Logo (White BG)", href: "/brand/gencut-logo-light.svg" },
  { label: "Full Logo (Dark BG)", href: "/brand/gencut-logo-dark.svg" },
  { label: "Monochrome SVG", href: "/brand/gencut-logo-mono.svg" },
  { label: "Icon-Only SVG", href: "/brand/gencut-icon.svg" },
  { label: "Favicon SVG", href: "/brand/gencut-favicon.svg" },
];

export default function BrandIdentityPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-16 sm:px-6 lg:px-8">
      <section className="space-y-4 text-center">
        <Badge variant="default">Brand Identity System</Badge>
        <h1 className="text-4xl font-bold tracking-tight">{BRAND.name}</h1>
        <p className="text-lg font-medium text-[var(--brand-primary)]">
          {BRAND.tagline}
        </p>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[var(--muted-foreground)]">
          {BRAND.attribution}
        </p>
      </section>

      {/* Logo Surface Variants */}
      <section className="grid gap-6 md:grid-cols-2">
        <Card className="bg-white text-[#090A0F]">
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-[#666677]">
              White Background — Full Horizontal Lockup
            </CardTitle>
          </CardHeader>
          <CardContent className="flex min-h-[140px] items-center justify-center rounded-2xl border border-slate-100 bg-white mx-6 mb-6">
            <BrandLogo
              href={null}
              surface="light"
              size="lg"
              showTagline
              showAttribution
            />
          </CardContent>
        </Card>

        <Card className="border-slate-800 bg-[#090A0F] text-white">
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-slate-400">
              Dark Background — Full Horizontal Lockup
            </CardTitle>
          </CardHeader>
          <CardContent className="flex min-h-[140px] items-center justify-center rounded-2xl border border-slate-800 bg-[#0B0C12] mx-6 mb-6">
            <BrandLogo
              href={null}
              surface="dark"
              size="lg"
              showTagline
              showAttribution
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-[var(--muted-foreground)]">
              Stacked Lockup & Icon-Only Versions
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-around gap-8 py-6">
            <BrandLogo
              href={null}
              variant="stacked"
              surface="light"
              size="lg"
              showTagline
              showAttribution
            />
            <div className="flex items-center gap-4">
              <BrandMark surface="light" framed size={48} />
              <BrandMark surface="dark" framed size={48} />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm font-semibold text-[var(--muted-foreground)]">
              Monochrome & Favicon Versions
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-around gap-6 py-6">
            <div className="rounded-xl bg-white p-4 text-[#090A0F] ring-1 ring-slate-200">
              <BrandLogo href={null} surface="mono" size="md" showTagline />
            </div>
            <div className="rounded-xl bg-[#090A0F] p-4 text-white">
              <BrandMark surface="mono" size={40} />
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#090A0F] shadow-brand">
                <BrandMark surface="dark" size={34} />
              </div>
              <span className="text-[11px] text-[var(--muted-foreground)]">
                Favicon (16px–64px)
              </span>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Color System */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight">Core Brand Palette</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {PALETTE.map((swatch) => (
            <Card key={swatch.hex} className="overflow-hidden">
              <div className="h-20 w-full" style={{ backgroundColor: swatch.hex }} />
              <CardContent className="pt-4">
                <p className="text-sm font-semibold">{swatch.name}</p>
                <p className="font-mono text-xs text-[var(--brand-primary)]">{swatch.hex}</p>
                <p className="mt-1 text-xs text-[var(--muted-foreground)]">{swatch.role}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Static SVG Downloads */}
      <section className="space-y-4">
        <h2 className="text-xl font-bold tracking-tight">Official SVG Assets</h2>
        <div className="flex flex-wrap gap-3">
          {DOWNLOADS.map((asset) => (
            <Button key={asset.href} asChild variant="outline" size="sm">
              <a href={asset.href} download>
                <Download className="h-3.5 w-3.5" />
                {asset.label}
              </a>
            </Button>
          ))}
        </div>
      </section>
    </div>
  );
}
