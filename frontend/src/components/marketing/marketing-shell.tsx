"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Menu, X } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";
import { isTauriDesktop } from "@/lib/desktop/tauri-bridge";
import { cn } from "@/lib/utils";

const HEADER_NAV = [
  { label: "Features", href: ROUTES.marketing.features },
  { label: "How It Works", href: ROUTES.marketing.howItWorks },
  { label: "Pricing", href: ROUTES.marketing.pricing },
  { label: "About", href: ROUTES.marketing.about },
  { label: "FAQ", href: ROUTES.marketing.faq },
  { label: "Contact", href: ROUTES.marketing.contact },
];

export function MarketingShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const isDesktopBuild = process.env.NEXT_PUBLIC_DESKTOP_MODE === "true";

  React.useEffect(() => {
    if (isDesktopBuild || isTauriDesktop()) {
      router.replace("/app/editor?projectId=local");
    }
  }, [isDesktopBuild, router]);

  if (isDesktopBuild) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#090A0F] text-slate-200">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#818CF8]">
          {BRAND.company} • {BRAND.name}
        </p>
        <p className="mt-2 text-sm text-slate-400">Launching Desktop Studio Editor...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--background)]">
      {/* Announcement Bar */}
      <div className="border-b border-[#222638] bg-[#090A0F] px-4 py-2 text-center text-xs text-slate-300">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#818CF8]">
            {BRAND.company}
          </span>
          <span className="text-slate-600">|</span>
          <span>
            GEN CUT AI Studio Architecture — Reference-guided editing, B-roll sync & FFmpeg 4K pipeline.
          </span>
          <Link
            href={ROUTES.marketing.howItWorks}
            className="inline-flex items-center gap-1 font-medium text-white underline-offset-4 hover:underline"
          >
            See workflow
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      </div>

      {/* Responsive Sticky Navigation */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <BrandLogo href={ROUTES.marketing.home} />

          <nav
            className="hidden items-center gap-6 text-sm font-medium lg:flex"
            aria-label="Primary Navigation"
          >
            {HEADER_NAV.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "transition-colors",
                    active
                      ? "font-semibold text-[var(--foreground)]"
                      : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            <Button asChild variant="ghost" size="sm">
              <Link href={ROUTES.auth.login}>Sign In</Link>
            </Button>
            <Button asChild variant="default" size="sm">
              <Link href={ROUTES.auth.register}>Get Started</Link>
            </Button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--foreground)] lg:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <div className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-4 lg:hidden">
            <nav className="flex flex-col gap-2" aria-label="Mobile Navigation">
              {HEADER_NAV.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "rounded-lg px-3 py-2 text-sm font-medium",
                    pathname === item.href
                      ? "bg-[var(--surface-subtle)] text-[var(--foreground)]"
                      : "text-[var(--muted-foreground)]"
                  )}
                >
                  {item.label}
                </Link>
              ))}
              <div className="mt-2 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3">
                <Button asChild variant="outline" size="sm">
                  <Link href={ROUTES.auth.login}>Sign In</Link>
                </Button>
                <Button asChild variant="default" size="sm">
                  <Link href={ROUTES.auth.register}>Get Started</Link>
                </Button>
              </div>
            </nav>
          </div>
        ) : null}
      </header>

      <main className="flex-1">{children}</main>

      {/* Commercial Multi-Column Footer */}
      <footer className="border-t border-[var(--border)] bg-[var(--surface-subtle)] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
            <div className="space-y-4">
              <BrandLogo
                href={ROUTES.marketing.home}
                showTagline
                showAttribution
              />
              <p className="max-w-xs text-xs leading-relaxed text-[var(--muted-foreground)]">
                Commercial video editing platform combining reference-driven
                timeline automation with distributed FFmpeg rendering.
              </p>
            </div>

            <div className="space-y-3 text-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--foreground)]">
                Product
              </p>
              <ul className="space-y-2 text-xs text-[var(--muted-foreground)]">
                <li>
                  <Link href={ROUTES.marketing.features} className="hover:text-[var(--foreground)]">
                    Features
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.howItWorks} className="hover:text-[var(--foreground)]">
                    How It Works
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.pricing} className="hover:text-[var(--foreground)]">
                    Pricing
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.app.dashboard} className="hover:text-[var(--foreground)]">
                    Creator Studio
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3 text-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--foreground)]">
                Company
              </p>
              <ul className="space-y-2 text-xs text-[var(--muted-foreground)]">
                <li>
                  <Link href={ROUTES.marketing.about} className="hover:text-[var(--foreground)]">
                    About {BRAND.company}
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.faq} className="hover:text-[var(--foreground)]">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.contact} className="hover:text-[var(--foreground)]">
                    Contact Sales & Support
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.brand} className="hover:text-[var(--foreground)]">
                    Brand Identity
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3 text-sm">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[var(--foreground)]">
                Legal & Ops
              </p>
              <ul className="space-y-2 text-xs text-[var(--muted-foreground)]">
                <li>
                  <Link href={ROUTES.marketing.privacy} className="hover:text-[var(--foreground)]">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.terms} className="hover:text-[var(--foreground)]">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.marketing.refundPolicy} className="hover:text-[var(--foreground)]">
                    Refund Policy
                  </Link>
                </li>
                <li>
                  <Link href={ROUTES.admin.overview} className="hover:text-[var(--foreground)]">
                    Admin Console
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-[var(--border)] pt-6 text-xs text-[var(--muted-foreground)] sm:flex-row sm:items-center">
            <span>{BRAND.name} — {BRAND.tagline}</span>
            <span>{BRAND.copyright}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
