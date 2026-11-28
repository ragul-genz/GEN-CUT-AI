import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MetricsOverview } from "@/features/analytics";

export default function AdminOverviewPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Platform Operations
          </h1>
          <p className="text-sm text-slate-400">
            Monitor FastAPI health, Celery queues, FFmpeg workers, and tenant accounts.
          </p>
        </div>
        <Badge variant="default">Architecture Ready</Badge>
      </div>

      <MetricsOverview dark />

      <Card className="border-slate-800 bg-[#12141f] text-slate-100">
        <CardHeader>
          <CardTitle>Cluster Topology</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm text-slate-300 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">API Gateway</p>
            <p className="mt-1 font-semibold">FastAPI v0.1 (/api/v1)</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">Broker & State</p>
            <p className="mt-1 font-semibold">Redis 7 + PostgreSQL 16</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <p className="text-xs text-slate-400">Media Workers</p>
            <p className="mt-1 font-semibold">Celery + FFmpeg</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
