"use client";

import * as React from "react";
import { Check, CreditCard, Receipt } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PRICING_TIERS } from "@/lib/data/marketing-data";
import { cn } from "@/lib/utils";

const INVOICES = [
  { id: "INV-2026-11", date: "Nov 01, 2026", plan: "Studio Team", amount: "$79.00", status: "Paid" },
  { id: "INV-2026-10", date: "Oct 01, 2026", plan: "Studio Team", amount: "$79.00", status: "Paid" },
];

export default function SubscriptionPage() {
  const [selectedPlan, setSelectedPlan] = React.useState("studio");
  const [annual, setAnnual] = React.useState(false);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Subscription</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage your GEN CUT AI billing tier, payment method, and invoices.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-1 text-xs font-medium">
          <button
            type="button"
            onClick={() => setAnnual(false)}
            className={cn(
              "rounded-md px-3 py-1",
              !annual ? "bg-[#0B0D14] text-white" : "text-[var(--muted-foreground)]"
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setAnnual(true)}
            className={cn(
              "rounded-md px-3 py-1",
              annual ? "bg-[#0B0D14] text-white" : "text-[var(--muted-foreground)]"
            )}
          >
            Annual (-20%)
          </button>
        </div>
      </div>

      {/* Active Plan Cards */}
      <div className="grid gap-5 md:grid-cols-3">
        {PRICING_TIERS.map((tier) => {
          const isCurrent = selectedPlan === tier.id;
          const price = annual ? tier.annualPrice : tier.monthlyPrice;
          return (
            <Card
              key={tier.id}
              className={cn(
                "flex flex-col justify-between",
                isCurrent && "border-[var(--brand-primary)] ring-1 ring-[var(--brand-primary)]"
              )}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{tier.name}</CardTitle>
                  {isCurrent ? <Badge variant="success">Active</Badge> : null}
                </div>
                <p className="pt-2 text-2xl font-bold">
                  ${price}
                  <span className="text-xs font-normal text-[var(--muted-foreground)]">/mo</span>
                </p>
                <p className="text-xs text-[var(--muted-foreground)]">{tier.description}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                  {tier.specs.map((spec) => (
                    <li key={spec} className="flex items-center gap-2">
                      <Check className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant={isCurrent ? "outline" : "default"}
                  size="sm"
                  className="w-full"
                  onClick={() => setSelectedPlan(tier.id)}
                >
                  {isCurrent ? "Current Plan" : `Switch to ${tier.name}`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Billing History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="h-4 w-4 text-[var(--brand-primary)]" />
            Invoice History
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border)]">
          {INVOICES.map((inv) => (
            <div key={inv.id} className="flex items-center justify-between py-3 text-xs">
              <div className="flex items-center gap-3">
                <CreditCard className="h-4 w-4 text-[var(--muted-foreground)]" />
                <div>
                  <p className="font-mono font-semibold">{inv.id}</p>
                  <p className="text-[var(--muted-foreground)]">
                    {inv.plan} • {inv.date}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono font-semibold">{inv.amount}</span>
                <Badge variant="success">{inv.status}</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
