import Link from "next/link";
import { CtaBanner } from "@/components/marketing/cta-banner";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-16 px-4 py-16 sm:px-6 lg:px-8">
      <header className="space-y-5">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          ABOUT {BRAND.company}
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Building precision post-production tools for modern storytellers.
        </h1>
        <p className="max-w-3xl text-base leading-relaxed text-[var(--muted-foreground)]">
          {BRAND.name} is developed by {BRAND.company} to eliminate repetitive
          rough-cut labor without taking creative control away from the editor.
          Every timeline decision remains transparent, inspectable, and editable.
        </p>
      </header>

      <section className="grid gap-8 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-8 sm:grid-cols-2 sm:items-center">
        <BrandLogo
          href={null}
          variant="stacked"
          size="lg"
          showTagline
          showAttribution
        />
        <div className="space-y-4">
          <h2 className="text-xl font-semibold">Engineering Philosophy</h2>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            We treat video editing as deterministic systems engineering: fast
            browser proxies, clean REST/WebSocket orchestration, isolated worker
            queues, and broadcast-compliant FFmpeg pipelines.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link href={ROUTES.marketing.brand}>Explore Brand System</Link>
          </Button>
        </div>
      </section>

      <CtaBanner />
    </div>
  );
}
