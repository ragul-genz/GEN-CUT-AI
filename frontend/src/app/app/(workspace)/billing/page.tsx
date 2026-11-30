"use client";

import * as React from "react";
import {
  AlertTriangle,
  BarChart3,
  Check,
  Coins,
  CreditCard,
  History,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  billingService,
  type BillingOverview,
  type CheckoutResponse,
  type CreditTransaction,
  type SubscriptionPlan,
} from "@/services/billing.service";
import { cn } from "@/lib/utils";

function formatMoney(cents: number, currency: string): string {
  const amount = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(amount);
}

export default function BillingAndCreditsPage() {
  const { accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [plans, setPlans] = React.useState<SubscriptionPlan[]>([]);
  const [summary, setSummary] = React.useState<BillingOverview | null>(null);
  const [transactions, setTransactions] = React.useState<CreditTransaction[]>([]);
  const [annual, setAnnual] = React.useState(false);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [switchingPlan, setSwitchingPlan] = React.useState<string | null>(null);
  const [checkoutNotice, setCheckoutNotice] = React.useState<CheckoutResponse | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const syncKey = isRealSession && accessToken ? `${accessToken}:${refreshTick}` : null;
  const loading = Boolean(syncKey && loadedKey !== syncKey);

  React.useEffect(() => {
    if (!isRealSession || !accessToken || !syncKey) return;
    let active = true;
    Promise.all([
      billingService.listPlans(accessToken),
      billingService.getSummary(accessToken),
      billingService.listTransactions(accessToken, 50),
    ])
      .then(([planRows, summaryData, txRows]) => {
        if (!active) return;
        setPlans(planRows);
        setSummary(summaryData);
        setTransactions(txRows);
        setLoadedKey(syncKey);
      })
      .catch((err) => {
        if (!active) return;
        setErrorMsg(err instanceof Error ? err.message : "Failed to load billing data.");
        setLoadedKey(syncKey);
      });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken, syncKey]);

  function reloadBilling() {
    setErrorMsg(null);
    setRefreshTick((t) => t + 1);
  }

  async function handlePlanChange(planCode: "free" | "pro" | "business") {
    if (!isRealSession || !accessToken) return;
    setSwitchingPlan(planCode);
    setErrorMsg(null);
    setCheckoutNotice(null);
    try {
      const res = await billingService.checkout(
        { plan_code: planCode, billing_cycle: annual ? "annual" : "monthly" },
        accessToken
      );
      setCheckoutNotice(res);
      reloadBilling();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to process plan change.");
    } finally {
      setSwitchingPlan(null);
    }
  }

  const balance = summary?.balance;
  const sub = summary?.subscription;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Credits &amp; Billing</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Live database-backed credit balance, AI &amp; FFmpeg render usage, and subscription management.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={reloadBilling}
            disabled={loading}
          >
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", loading && "animate-spin")} />
            Refresh
          </Button>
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
      </div>

      {!isRealSession ? (
        <Card>
          <CardContent className="p-6 text-sm text-[var(--muted-foreground)]">
            Sign in with a creator account to view your live PostgreSQL credit balance, usage ledger, and subscription tier.
          </CardContent>
        </Card>
      ) : null}

      {balance?.is_low_credit ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>Low Credit Warning:</strong> You have {balance.available_credits} credits remaining
              (threshold: {balance.low_credit_threshold}). Upgrade your plan or contact Admin before starting large 4K renders.
            </span>
          </div>
        </div>
      ) : null}

      {errorMsg ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          {errorMsg}
        </div>
      ) : null}

      {checkoutNotice ? (
        <div
          className={cn(
            "rounded-xl border px-4 py-3 text-xs",
            checkoutNotice.status === "completed"
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
              : "border-amber-500/40 bg-amber-500/10 text-amber-200"
          )}
        >
          <p className="font-semibold">
            {checkoutNotice.plan_code.toUpperCase()} ({checkoutNotice.billing_cycle}) — {checkoutNotice.status}
          </p>
          <p className="mt-0.5">{checkoutNotice.message}</p>
          {checkoutNotice.order_id ? (
            <p className="mt-1 font-mono text-[11px]">Razorpay Order ID: {checkoutNotice.order_id}</p>
          ) : null}
        </div>
      ) : null}

      {/* Top KPI Cards */}
      {summary && balance && sub ? (
        <div className="grid gap-4 md:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                Available Credits
              </CardTitle>
              <Coins className="h-4 w-4 text-[#818cf8]" />
            </CardHeader>
            <CardContent>
              <p className="font-mono text-2xl font-bold">{balance.available_credits}</p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Granted: {balance.lifetime_granted} • Refunded: {balance.lifetime_refunded}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                Monthly Usage
              </CardTitle>
              <BarChart3 className="h-4 w-4 text-[#818cf8]" />
            </CardHeader>
            <CardContent>
              <p className="font-mono text-2xl font-bold">{summary.monthly_credits_used}</p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                {summary.monthly_ai_jobs} AI jobs • {summary.monthly_render_jobs} renders
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                Current Plan
              </CardTitle>
              <Sparkles className="h-4 w-4 text-[#818cf8]" />
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <p className="text-xl font-bold">{sub.plan_name}</p>
                <Badge variant="success" className="capitalize">
                  {sub.status}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                Up to {sub.max_resolution} • {sub.max_projects} projects
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-xs font-medium uppercase tracking-wider text-[var(--muted-foreground)]">
                Renewal &amp; Gateway
              </CardTitle>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </CardHeader>
            <CardContent>
              <p className="font-mono text-sm font-semibold">
                {new Date(sub.current_period_end).toLocaleDateString()}
              </p>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                {summary.payment_configured
                  ? `Gateway: ${summary.payment_provider} (Active)`
                  : "Gateway: Not Configured"}
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Subscription Plans */}
      {plans.length > 0 ? (
        <div className="grid gap-5 md:grid-cols-3">
          {plans.map((tier) => {
            const isCurrent = sub?.plan_code === tier.code;
            const cents = annual ? tier.annual_price_cents : tier.monthly_price_cents;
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
                    {formatMoney(cents, tier.currency)}
                    <span className="text-xs font-normal text-[var(--muted-foreground)]">/mo</span>
                  </p>
                  <p className="text-xs text-[var(--muted-foreground)]">{tier.description}</p>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ul className="space-y-2 border-t border-[var(--border)] pt-3 text-xs">
                    {tier.features.map((spec) => (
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
                    disabled={isCurrent || switchingPlan === tier.code}
                    onClick={() => void handlePlanChange(tier.code as "free" | "pro" | "business")}
                  >
                    {isCurrent
                      ? "Current Plan"
                      : switchingPlan === tier.code
                        ? "Processing..."
                        : tier.code === "free"
                          ? "Downgrade to Free"
                          : `Upgrade to ${tier.name}`}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : null}

      {/* Usage Analytics Breakdown */}
      {summary ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CreditCard className="h-4 w-4 text-[#818cf8]" />
              Monthly Usage Analytics
            </CardTitle>
          </CardHeader>
          <CardContent>
            {summary.usage_breakdown.length === 0 ? (
              <p className="text-xs text-[var(--muted-foreground)]">
                No metered AI or FFmpeg render operations recorded this billing cycle yet.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border)] text-xs">
                {summary.usage_breakdown.map((row) => (
                  <div key={row.operation_type} className="flex flex-wrap items-center justify-between py-2.5">
                    <div>
                      <p className="font-mono font-semibold text-white">{row.operation_type}</p>
                      <p className="text-[var(--muted-foreground)]">{row.count} operation(s)</p>
                    </div>
                    <div className="font-mono text-right">
                      <span className="font-semibold text-white">-{row.credits_charged} credits</span>
                      {row.credits_refunded > 0 ? (
                        <span className="ml-2 text-emerald-400">+{row.credits_refunded} refunded</span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* Credit Transaction Ledger */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-[#818cf8]" />
            Credit Transaction Ledger ({transactions.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border)] text-xs">
          {transactions.length === 0 ? (
            <p className="py-3 text-[var(--muted-foreground)]">No credit transactions recorded yet.</p>
          ) : (
            transactions.map((tx) => (
              <div key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                <div>
                  <p className="font-medium text-white">{tx.description}</p>
                  <p className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {new Date(tx.created_at).toLocaleString()} • {tx.operation_type} • {tx.tx_type}
                  </p>
                </div>
                <div className="flex items-center gap-4 font-mono">
                  <span className={cn("font-semibold", tx.amount >= 0 ? "text-emerald-400" : "text-amber-300")}>
                    {tx.amount >= 0 ? `+${tx.amount}` : tx.amount}
                  </span>
                  <Badge variant="outline">Bal: {tx.balance_after}</Badge>
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
