import { CreditCard, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function PlanSummaryCard() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Billing & Render Credits</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Manage your GEN CUT AI subscription tier and monthly export minutes.
        </p>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-[var(--brand-primary)]" />
            Studio Plan (Preview)
          </CardTitle>
          <Badge variant="default">Stripe Integration Ready</Badge>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-medium">4K Exports & Priority Celery Queue</p>
            <p className="text-xs text-[var(--muted-foreground)]">
              Billing webhooks and metered usage ledger will activate in Phase 6.
            </p>
          </div>
          <Button variant="gradient">
            <Zap className="h-4 w-4" />
            Manage Subscription
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
