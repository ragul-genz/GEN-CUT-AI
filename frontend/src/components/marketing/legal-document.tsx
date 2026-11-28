import { BRAND } from "@/lib/constants/brand";

interface LegalSection {
  heading: string;
  body: string;
}

interface LegalDocumentProps {
  title: string;
  effectiveDate: string;
  summary: string;
  sections: LegalSection[];
}

export function LegalDocument({
  title,
  effectiveDate,
  summary,
  sections,
}: LegalDocumentProps) {
  return (
    <article className="mx-auto max-w-3xl space-y-10 px-4 py-16 sm:px-6 lg:px-8">
      <header className="space-y-3 border-b border-[var(--border)] pb-8">
        <p className="font-mono text-xs uppercase tracking-widest text-[var(--brand-primary)]">
          {BRAND.company} Legal
        </p>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="font-mono text-xs text-[var(--muted-foreground)]">
          Effective Date: {effectiveDate}
        </p>
        <p className="pt-2 text-sm leading-relaxed text-[var(--muted-foreground)]">
          {summary}
        </p>
      </header>

      <div className="space-y-8">
        {sections.map((section) => (
          <section key={section.heading} className="space-y-2">
            <h2 className="text-lg font-semibold tracking-tight">{section.heading}</h2>
            <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
              {section.body}
            </p>
          </section>
        ))}
      </div>
    </article>
  );
}
