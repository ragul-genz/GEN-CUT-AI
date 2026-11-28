import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";

export function CtaBanner() {
  return (
    <section className="rounded-xl border border-[#222638] bg-[#090A0F] px-6 py-12 text-white sm:px-12 sm:py-16">
      <div className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
        <div className="max-w-xl space-y-3">
          <p className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-[#818CF8]">
            {BRAND.name} — {BRAND.tagline}
          </p>
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            From Raw Footage to Professional Videos. Automatically.
          </h2>
          <p className="text-sm text-slate-400">
            Start cutting your first sequence with reference matching, B-roll
            alignment, and broadcast audio mastering.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button asChild variant="gradient" size="lg">
            <Link href={ROUTES.auth.register}>
              Get Started Free
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="border-slate-700 text-white hover:bg-white/10"
          >
            <Link href={ROUTES.marketing.contact}>Contact Sales</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
