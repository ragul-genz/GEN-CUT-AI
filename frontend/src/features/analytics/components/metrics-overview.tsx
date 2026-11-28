import { Activity, Cpu, Film, Users } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const METRIC_CARDS = [
  { label: "Active Creators", value: "1,284", icon: Users, note: "Placeholder telemetry" },
  { label: "Queued FFmpeg Jobs", value: "14", icon: Cpu, note: "Celery Redis broker" },
  { label: "Renders (24h)", value: "3,920", icon: Film, note: "99.4% success rate" },
  { label: "Worker Capacity", value: "68%", icon: Activity, note: "Autoscale standby" },
];

export function MetricsOverview({ dark = false }: { dark?: boolean }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {METRIC_CARDS.map((metric) => {
        const Icon = metric.icon;
        return (
          <Card
            key={metric.label}
            className={
              dark
                ? "border-slate-800 bg-[#12141f] text-slate-100"
                : undefined
            }
          >
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium text-[var(--muted-foreground)]">
                {metric.label}
              </CardTitle>
              <Icon className="h-4 w-4 text-[var(--brand-primary)]" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metric.value}</div>
              <p className="mt-1 text-xs text-[var(--muted-foreground)]">
                {metric.note}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
