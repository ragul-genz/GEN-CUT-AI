import { Mail, MessageSquare, ShieldCheck } from "lucide-react";
import { ContactForm } from "@/components/marketing/contact-form";
import { BRAND } from "@/lib/constants/brand";

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8">
      <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="space-y-6">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--brand-primary)]">
            CONTACT
          </p>
          <h1 className="text-4xl font-bold tracking-tight">
            Talk with the {BRAND.name} team.
          </h1>
          <p className="text-sm leading-relaxed text-[var(--muted-foreground)]">
            Questions about Studio plans, enterprise render concurrency, or
            technical support? Reach out directly.
          </p>

          <div className="space-y-4 border-t border-[var(--border)] pt-6 text-sm">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 text-[var(--brand-primary)]" />
              <div>
                <p className="font-medium">Direct Email</p>
                <p className="font-mono text-xs text-[var(--muted-foreground)]">
                  {BRAND.supportEmail}
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MessageSquare className="mt-0.5 h-4 w-4 text-[var(--brand-primary)]" />
              <div>
                <p className="font-medium">Response Time</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Within 1 business day for Creator & Studio accounts.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 text-[var(--brand-primary)]" />
              <div>
                <p className="font-medium">Parent Organization</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {BRAND.attribution}
                </p>
              </div>
            </div>
          </div>
        </div>

        <ContactForm />
      </div>
    </div>
  );
}
