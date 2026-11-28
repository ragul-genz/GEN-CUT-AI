import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CtaBanner } from "@/components/marketing/cta-banner";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants/routes";
import { WORKFLOW_STEPS } from "@/lib/data/marketing-data";

export default function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-16 px-4 py-16 sm:px-6 lg:px-8">
      <header className="max-w-3xl space-y-4">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          HOW IT WORKS
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          From raw camera card to final export in four stages.
        </h1>
        <p className="text-base leading-relaxed text-[var(--muted-foreground)]">
          Upload your footage, attach a reference edit, inspect the generated
          multi-track timeline, and render in 4K.
        </p>
      </header>

      <div className="space-y-6">
        {WORKFLOW_STEPS.map((item) => (
          <div
            key={item.step}
            className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-[120px_1fr_260px] sm:items-center"
          >
            <span className="font-mono text-sm font-bold text-[var(--brand-primary)]">
              STAGE {item.step}
            </span>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold">{item.title}</h2>
              <p className="text-sm text-[var(--muted-foreground)]">
                {item.description}
              </p>
            </div>
            <p className="rounded-lg bg-[var(--surface-subtle)] p-3 font-mono text-xs text-[var(--muted-foreground)]">
              {item.detail}
            </p>
          </div>
        ))}
      </div>

      <div className="flex items-center gap-4">
        <Button asChild size="lg">
          <Link href={ROUTES.app.editor("demo-project")}>
            Open Interactive Studio
            <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
        <Button asChild variant="outline" size="lg">
          <Link href={ROUTES.marketing.pricing}>Compare Plans</Link>
        </Button>
      </div>

      <CtaBanner />
    </div>
  );
}
