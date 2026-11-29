import Link from "next/link";
import { Activity, HardDrive, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROUTES } from "@/lib/constants/routes";

const USAGE_METERS = [
  {
    icon: Scissors,
    label: "Monthly Video Ingest & Cut Quota",
    used: "186 mins",
    total: "300 mins",
    percent: 62,
  },
  {
    icon: Activity,
    label: "4K Priority Render Minutes",
    used: "42 mins",
    total: "120 mins",
    percent: 35,
  },
  {
    icon: HardDrive,
    label: "Cloud Media Storage",
    used: "18.4 GB",
    total: "100 GB",
    percent: 18,
  },
];

const PROJECT_BREAKDOWN = [
  { project: "Product Launch Reel — Q4", ingest: "64 mins", renders: "18 mins", storage: "7.2 GB" },
  { project: "GEN Z Neural-X Keynote Cutdown", ingest: "48 mins", renders: "12 mins", storage: "4.8 GB" },
  { project: "Studio Founder Interview — Ep. 4", ingest: "74 mins", renders: "12 mins", storage: "6.4 GB" },
];

export default function UsageAndCreditsPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Usage & Credits</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Monitor source ingest minutes, 4K render credits, and media bin storage.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={ROUTES.app.billing}>Upgrade Quota</Link>
        </Button>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        {USAGE_METERS.map((meter) => {
          const Icon = meter.icon;
          return (
            <Card key={meter.label}>
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <Icon className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span className="font-mono text-xs text-[var(--muted-foreground)]">
                    {meter.percent}%
                  </span>
                </div>
                <CardTitle className="pt-2 text-sm font-medium text-[var(--muted-foreground)]">
                  {meter.label}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                <p className="font-mono text-lg font-bold">
                  {meter.used}{" "}
                  <span className="text-xs font-normal text-[var(--muted-foreground)]">
                    / {meter.total}
                  </span>
                </p>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-subtle)]">
                  <div
                    className="h-full bg-[var(--brand-primary)]"
                    style={{ width: `${meter.percent}%` }}
                  />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Credit Consumption by Project</CardTitle>
        </CardHeader>
        <CardContent className="divide-y divide-[var(--border)]">
          {PROJECT_BREAKDOWN.map((row) => (
            <div
              key={row.project}
              className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs first:pt-0 last:pb-0"
            >
              <span className="font-semibold">{row.project}</span>
              <div className="flex gap-6 font-mono text-[var(--muted-foreground)]">
                <span>Ingest: {row.ingest}</span>
                <span>Render: {row.renders}</span>
                <span>Storage: {row.storage}</span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
