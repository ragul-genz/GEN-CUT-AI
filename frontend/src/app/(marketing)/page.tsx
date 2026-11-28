import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";
import { CtaBanner } from "@/components/marketing/cta-banner";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { InteractiveProductPreview } from "@/components/marketing/interactive-preview";
import { PricingGrid } from "@/components/marketing/pricing-grid";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";
import { CAPABILITIES, FAQ_ITEMS, WORKFLOW_STEPS } from "@/lib/data/marketing-data";

export default function MarketingHomePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-24 px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
      {/* Hero Section */}
      <section className="mx-auto max-w-4xl space-y-6">
        <p className="border-l-2 border-[var(--brand-primary)] pl-3 font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted-foreground)]">
          {BRAND.name} • {BRAND.attribution}
        </p>

        <h1 className="text-4xl font-bold tracking-tight text-[#0B0D14] sm:text-5xl lg:text-[3.5rem] lg:leading-[1.08]">
          From Raw Footage to Professional Videos. Automatically.
        </h1>

        <p className="max-w-2xl text-lg leading-relaxed text-[var(--muted-foreground)]">
          Upload your footage. Share your reference. Let GEN CUT AI handle the editing.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <Button asChild size="lg">
            <Link href={ROUTES.auth.register}>
              Get Started
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <a href="#product-preview">
              <Play className="h-3.5 w-3.5" />
              Watch Demo
            </a>
          </Button>
        </div>

        <div className="grid max-w-2xl grid-cols-3 gap-6 border-t border-[var(--border)] pt-6 text-xs">
          <div>
            <p className="font-mono font-semibold text-[#0B0D14]">Reference-Driven</p>
            <p className="mt-0.5 text-[var(--muted-foreground)]">Pacing & shot cadence</p>
          </div>
          <div>
            <p className="font-mono font-semibold text-[#0B0D14]">-14 LUFS</p>
            <p className="mt-0.5 text-[var(--muted-foreground)]">Broadcast voice master</p>
          </div>
          <div>
            <p className="font-mono font-semibold text-[#0B0D14]">4K 60 FPS</p>
            <p className="mt-0.5 text-[var(--muted-foreground)]">Distributed FFmpeg export</p>
          </div>
        </div>
      </section>

      {/* Interactive Product Preview + RAW to Final Before/After */}
      <section aria-label="Interactive Product Preview">
        <InteractiveProductPreview />
      </section>

      {/* Reference Editing Explanation */}
      <section className="grid gap-10 border-t border-[var(--border)] pt-16 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <div className="space-y-4">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            REFERENCE EDITING
          </p>
          <h2 className="text-3xl font-bold tracking-tight">
            Edit in the rhythm of any benchmark video.
          </h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            Instead of prompting blindly, point GEN CUT AI to a reference video
            or studio preset. Our structural analyzer extracts pacing curves,
            cut density, cutaway timing, and tonal balance—then builds an
            editable timeline tailored to your raw takes.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.marketing.howItWorks}>
              Explore Reference Pipeline
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { label: "01. CADENCE", value: "2.4s avg cut", note: "Matches intro hook & body tempo" },
            { label: "02. FRAMING", value: "16:9 / 9:16", note: "Preserves subject composition" },
            { label: "03. GRADE", value: "LUT Profile", note: "Maps contrast & skin warmth" },
          ].map((stat) => (
            <Card key={stat.label}>
              <CardHeader className="pb-2">
                <p className="font-mono text-[10px] font-semibold tracking-wider text-[var(--brand-primary)]">
                  {stat.label}
                </p>
                <CardTitle className="text-lg">{stat.value}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-xs text-[var(--muted-foreground)]">{stat.note}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Core Editing Capabilities (B-Roll, Noise Removal, Color Grading, Reference) */}
      <section className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
              POST-PRODUCTION ENGINE
            </p>
            <h2 className="text-3xl font-bold tracking-tight">
              Every discipline of an editing suite, unified.
            </h2>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.marketing.features}>View All Features</Link>
          </Button>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          {CAPABILITIES.map((cap) => (
            <Card key={cap.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-semibold tracking-wider text-[var(--brand-primary)]">
                    {cap.tag}
                  </span>
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {cap.metrics}
                  </span>
                </div>
                <CardTitle className="pt-2 text-lg">{cap.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                  {cap.summary}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Workflow Explanation */}
      <section className="space-y-8 border-t border-[var(--border)] pt-16">
        <div className="max-w-2xl space-y-2">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            WORKFLOW
          </p>
          <h2 className="text-3xl font-bold tracking-tight">
            Four deterministic stages from ingest to master.
          </h2>
        </div>

        <div className="grid gap-6 md:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
            >
              <span className="font-mono text-xs font-bold text-[var(--brand-primary)]">
                STEP {item.step}
              </span>
              <h3 className="text-base font-semibold">{item.title}</h3>
              <p className="text-xs leading-relaxed text-[var(--muted-foreground)]">
                {item.description}
              </p>
              <p className="border-t border-[var(--border)] pt-3 font-mono text-[11px] text-[var(--muted-foreground)]">
                {item.detail}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Pricing Preview */}
      <section className="space-y-8 border-t border-[var(--border)] pt-16">
        <div className="mx-auto max-w-2xl space-y-2 text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            PRICING
          </p>
          <h2 className="text-3xl font-bold tracking-tight">
            Built for solo creators and post-production teams.
          </h2>
          <p className="text-sm text-[var(--muted-foreground)]">
            Transparent monthly and annual plans with zero hidden render fees.
          </p>
        </div>

        <PricingGrid />
      </section>

      {/* FAQ Preview */}
      <section className="mx-auto max-w-3xl space-y-8">
        <div className="space-y-2 text-center">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            FAQ
          </p>
          <h2 className="text-3xl font-bold tracking-tight">
            Frequently Asked Questions
          </h2>
        </div>

        <FaqAccordion items={FAQ_ITEMS.slice(0, 4)} />

        <div className="text-center">
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.marketing.faq}>Read All Questions</Link>
          </Button>
        </div>
      </section>

      {/* Final CTA */}
      <CtaBanner />
    </div>
  );
}
