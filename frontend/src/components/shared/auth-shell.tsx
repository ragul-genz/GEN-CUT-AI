import Link from "next/link";
import { LockKeyhole, ShieldCheck, Video } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { BrandMark } from "@/components/shared/brand-mark";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";

interface AuthShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

const TRUST_POINTS = [
  {
    icon: Video,
    title: "Frame-Accurate Cloud Studio",
    detail: "Reference-driven edits, proxy playback, and 4K FFmpeg exports.",
  },
  {
    icon: ShieldCheck,
    title: "Role-Based Workspace Security",
    detail: "Server-verified sessions, 2FA TOTP, and granular team permissions.",
  },
  {
    icon: LockKeyhole,
    title: "Isolated Media Storage",
    detail: "Encrypted project bins scoped strictly to your workspace.",
  },
];

export function AuthShell({ title, subtitle, children }: AuthShellProps) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[0.95fr_1.05fr]">
      {/* Branded Studio Left Column */}
      <aside className="hidden flex-col justify-between border-r border-[#222638] bg-[#090A0F] p-10 text-slate-200 lg:flex">
        <BrandLogo
          href={ROUTES.marketing.home}
          surface="dark"
          showTagline
          showAttribution
        />

        <div className="my-auto max-w-md space-y-8">
          <div className="space-y-4">
            <BrandMark surface="dark" framed size={48} />
            <h2 className="text-3xl font-bold tracking-tight text-white">
              {BRAND.tagline}
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              Sign in to access your GEN CUT AI projects, reference edit
              timelines, and distributed FFmpeg render pipelines.
            </p>
          </div>

          <div className="space-y-4 border-t border-[#222638] pt-6">
            {TRUST_POINTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#222638] bg-[#10121A] text-[#818CF8]">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{item.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="text-xs text-slate-500">{BRAND.copyright}</p>
      </aside>

      {/* Clean Authentication Form Column */}
      <div className="flex flex-col justify-between bg-[var(--surface-subtle)] px-4 py-8 sm:px-8">
        <div className="mx-auto flex w-full max-w-md items-center justify-between lg:justify-end">
          <div className="lg:hidden">
            <BrandLogo href={ROUTES.marketing.home} showTagline />
          </div>
          <Link
            href={ROUTES.marketing.home}
            className="text-xs font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            Back to website
          </Link>
        </div>

        <main className="mx-auto my-8 w-full max-w-md">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-card sm:p-8">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-[#0B0D14]">
                {title}
              </h1>
              <p className="text-sm text-[var(--muted-foreground)]">{subtitle}</p>
            </div>
            <div className="space-y-5">{children}</div>
          </div>
        </main>

        <footer className="text-center text-xs text-[var(--muted-foreground)] lg:hidden">
          {BRAND.copyright}
        </footer>
        <div className="hidden lg:block" />
      </div>
    </div>
  );
}
