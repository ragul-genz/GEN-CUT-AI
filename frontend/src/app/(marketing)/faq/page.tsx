import { CtaBanner } from "@/components/marketing/cta-banner";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { FAQ_ITEMS } from "@/lib/data/marketing-data";

export default function FaqPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-14 px-4 py-16 sm:px-6 lg:px-8">
      <header className="space-y-3 text-center">
        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
          FAQ
        </p>
        <h1 className="text-4xl font-bold tracking-tight">
          Frequently Asked Questions
        </h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Everything you need to know about Reference Editing, supported formats, and billing.
        </p>
      </header>

      <FaqAccordion items={FAQ_ITEMS} />

      <CtaBanner />
    </div>
  );
}
