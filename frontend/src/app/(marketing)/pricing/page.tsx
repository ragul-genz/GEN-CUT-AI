import { CtaBanner } from "@/components/marketing/cta-banner";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { PricingGrid } from "@/components/marketing/pricing-grid";
import { FAQ_ITEMS } from "@/lib/data/marketing-data";

export default function PricingPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-20 px-4 py-16 sm:px-6 lg:px-8">
      <header className="mx-auto max-w-2xl space-y-4 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          PRICING
        </p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
          Simple, predictable plans for every editing workload.
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Start free, upgrade as your output scales, and cancel anytime.
        </p>
      </header>

      <PricingGrid />

      <section className="mx-auto max-w-3xl space-y-6">
        <h2 className="text-center text-2xl font-bold tracking-tight">
          Billing & Plan Questions
        </h2>
        <FaqAccordion items={FAQ_ITEMS.slice(2)} />
      </section>

      <CtaBanner />
    </div>
  );
}
