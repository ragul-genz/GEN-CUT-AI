"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { ROUTES } from "@/lib/constants/routes";
import { PRICING_TIERS } from "@/lib/data/marketing-data";
import { cn } from "@/lib/utils";

export function PricingGrid() {
  const [annual, setAnnual] = React.useState(true);

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={() => setAnnual(false)}
          className={cn(
            "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
            !annual
              ? "bg-[#0B0D14] text-white"
              : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          )}
        >
          Monthly
        </button>
        <button
          type="button"
          onClick={() => setAnnual(true)}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors",
            annual
              ? "bg-[#0B0D14] text-white"
              : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          )}
        >
          Annual
          <Badge variant="default" className="bg-[#4B4DFF] text-white">
            Save 20%
          </Badge>
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        {PRICING_TIERS.map((tier) => {
          const price = annual ? tier.annualPrice : tier.monthlyPrice;
          return (
            <Card
              key={tier.id}
              className={cn(
                "flex flex-col justify-between",
                tier.featured && "border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]"
              )}
            >
              <div>
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle>{tier.name}</CardTitle>
                    {tier.featured ? <Badge>Most Popular</Badge> : null}
                  </div>
                  <p className="pt-2 text-3xl font-bold tracking-tight">
                    ${price}
                    <span className="text-sm font-normal text-[var(--muted-foreground)]">
                      /month
                    </span>
                  </p>
                  <p className="pt-1 text-xs leading-relaxed text-[var(--muted-foreground)]">
                    {tier.description}
                  </p>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2.5 border-t border-[var(--border)] pt-4 text-sm">
                    {tier.specs.map((spec) => (
                      <li key={spec} className="flex items-start gap-2.5 text-xs text-[var(--foreground)]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
                        <span>{spec}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </div>
              <CardFooter>
                <Button
                  asChild
                  variant={tier.featured ? "gradient" : "outline"}
                  className="w-full"
                >
                  <Link href={ROUTES.auth.register}>{tier.ctaLabel}</Link>
                </Button>
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
