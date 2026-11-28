import { CtaBanner } from "@/components/marketing/cta-banner";
import { InteractiveProductPreview } from "@/components/marketing/interactive-preview";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CAPABILITIES } from "@/lib/data/marketing-data";

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-20 px-4 py-16 sm:px-6 lg:px-8">
      <header className="max-w-3xl space-y-4">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          CAPABILITIES
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Automated post-production with full timeline control.
        </h1>
        <p className="text-base leading-relaxed text-[var(--muted-foreground)]">
          GEN CUT AI pairs intelligent sequence assembly with non-destructive
          manual editing and deterministic FFmpeg exports.
        </p>
      </header>

      <div className="grid gap-6 md:grid-cols-2">
        {CAPABILITIES.map((cap) => (
          <Card key={cap.id}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-[var(--brand-primary)]">
                  {cap.tag}
                </span>
                <span className="font-mono text-xs text-[var(--muted-foreground)]">
                  {cap.metrics}
                </span>
              </div>
              <CardTitle className="pt-2 text-xl">{cap.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
                {cap.summary}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <InteractiveProductPreview />
      <CtaBanner />
    </div>
  );
}
