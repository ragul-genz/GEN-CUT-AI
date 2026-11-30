"use client";

import * as React from "react";
import { Coins, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import {
  billingService,
  type AdminBillingOverview,
  type AdminBillingUserRow,
} from "@/services/billing.service";

export function AdminBillingPanel() {
  const { accessToken } = useAuth();
  const [overview, setOverview] = React.useState<AdminBillingOverview | null>(null);
  const [refreshTick, setRefreshTick] = React.useState(0);
  const [loadedKey, setLoadedKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [actionMsg, setActionMsg] = React.useState<string | null>(null);
  const [adjustAmounts, setAdjustAmounts] = React.useState<Record<string, string>>({});

  const syncKey = accessToken && accessToken !== "dev-mock-token" ? `${accessToken}:${refreshTick}` : null;
  const loading = Boolean(syncKey && loadedKey !== syncKey);

  React.useEffect(() => {
    if (!accessToken || accessToken === "dev-mock-token" || !syncKey) return;
    let active = true;
    billingService
      .getAdminOverview(accessToken)
      .then((data) => {
        if (!active) return;
        setOverview(data);
        setLoadedKey(syncKey);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load admin billing overview.");
        setLoadedKey(syncKey);
      });
    return () => {
      active = false;
    };
  }, [accessToken, syncKey]);

  function reloadOverview() {
    setError(null);
    setRefreshTick((t) => t + 1);
  }

  async function handleAdjustCredits(userRow: AdminBillingUserRow) {
    if (!accessToken) return;
    const raw = Number(adjustAmounts[userRow.user_id] ?? 0);
    if (!Number.isFinite(raw) || raw === 0) return;
    setError(null);
    setActionMsg(null);
    try {
      const tx = await billingService.adminAdjustCredits(
        userRow.user_id,
        { amount: Math.trunc(raw), reason: "Admin credit adjustment via Platform Operations" },
        accessToken
      );
      setActionMsg(`Adjusted ${userRow.email} by ${tx.amount} credits (New balance: ${tx.balance_after}).`);
      setAdjustAmounts((prev) => ({ ...prev, [userRow.user_id]: "" }));
      reloadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Credit adjustment failed.");
    }
  }

  async function handleAssignPlan(userId: string, planCode: "free" | "pro" | "business") {
    if (!accessToken) return;
    setError(null);
    setActionMsg(null);
    try {
      const sub = await billingService.adminAssignSubscription(
        userId,
        { plan_code: planCode, grant_plan_credits: planCode !== "free" },
        accessToken
      );
      setActionMsg(`Assigned ${sub.plan_name} plan cleanly.`);
      reloadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Plan assignment failed.");
    }
  }

  return (
    <Card className="border-slate-800 bg-[#0F121C] text-slate-100">
      <CardHeader className="flex flex-row items-center justify-between border-b border-slate-800 pb-4">
        <div>
          <CardTitle className="flex items-center gap-2 text-base text-white">
            <Coins className="h-4 w-4 text-indigo-400" />
            Credit Ledger &amp; Subscription Controls
          </CardTitle>
          <p className="mt-1 text-xs text-slate-400">
            Manage tenant credit balances, subscription tiers, and audit recent transactions.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={reloadOverview} disabled={loading}>
          <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 pt-4">
        {error ? (
          <div className="flex items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}
        {actionMsg ? (
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {actionMsg}
          </div>
        ) : null}

        {overview ? (
          <>
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-800 bg-[#090B12] p-3">
                <p className="text-[11px] text-slate-400">Available Credits (All)</p>
                <p className="font-mono text-lg font-bold text-white">{overview.total_available_credits}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#090B12] p-3">
                <p className="text-[11px] text-slate-400">Lifetime Used</p>
                <p className="font-mono text-lg font-bold text-white">{overview.total_lifetime_used}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#090B12] p-3">
                <p className="text-[11px] text-slate-400">Lifetime Refunded</p>
                <p className="font-mono text-lg font-bold text-emerald-400">{overview.total_lifetime_refunded}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-[#090B12] p-3">
                <p className="text-[11px] text-slate-400">Paid Subscriptions</p>
                <p className="font-mono text-lg font-bold text-indigo-300">{overview.active_paid_subscriptions}</p>
              </div>
            </div>

            <div className="divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#090B12] px-3">
              {overview.users.slice(0, 12).map((u) => (
                <div key={u.user_id} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs">
                  <div>
                    <p className="font-medium text-white">{u.email}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      Plan: {u.plan_name} • Balance: {u.available_credits} • Used: {u.lifetime_used}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Plan for ${u.email}`}
                      value={u.plan_code}
                      onChange={(e) =>
                        void handleAssignPlan(u.user_id, e.target.value as "free" | "pro" | "business")
                      }
                      className="h-7 rounded border border-slate-700 bg-[#111524] px-2 text-[11px] text-white"
                    >
                      <option value="free">Free</option>
                      <option value="pro">Pro</option>
                      <option value="business">Business</option>
                    </select>
                    <input
                      type="number"
                      placeholder="+/- credits"
                      value={adjustAmounts[u.user_id] ?? ""}
                      onChange={(e) =>
                        setAdjustAmounts((prev) => ({ ...prev, [u.user_id]: e.target.value }))
                      }
                      className="h-7 w-24 rounded border border-slate-700 bg-[#111524] px-2 font-mono text-[11px] text-white"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      onClick={() => void handleAdjustCredits(u)}
                    >
                      Apply
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-300">Recent Ledger Events</p>
              <div className="max-h-48 overflow-y-auto divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#090B12] px-3 text-[11px]">
                {overview.recent_transactions.slice(0, 15).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between py-2">
                    <span className="truncate pr-2 text-slate-300">{tx.description}</span>
                    <Badge variant="outline" className="font-mono shrink-0">
                      {tx.amount >= 0 ? `+${tx.amount}` : tx.amount} (bal {tx.balance_after})
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
