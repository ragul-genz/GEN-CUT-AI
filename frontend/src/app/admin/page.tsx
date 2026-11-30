import { Badge } from "@/components/ui/badge";
import { ClusterSystemStatus, MetricsOverview } from "@/features/analytics";
import { AdminBillingPanel } from "@/features/analytics/components/admin-billing-panel";

export default function AdminOverviewPage() {
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Platform Operations
          </h1>
          <p className="text-sm text-slate-400">
            Monitor FastAPI health, Ollama/Qwen, Celery queues, FFmpeg workers, and tenant accounts.
          </p>
        </div>
        <Badge variant="default">Architecture Ready</Badge>
      </div>

      <MetricsOverview dark />

      <ClusterSystemStatus />

      <AdminBillingPanel />
    </div>
  );
}
