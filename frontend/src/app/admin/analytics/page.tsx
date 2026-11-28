import * as React from "react";
import { AdminPermissionGate } from "@/components/admin/admin-permission-gate";
import { MetricsOverview } from "@/features/analytics";

export default function AdminAnalyticsPage() {
  return (
    <React.Suspense fallback={null}>
      <AdminPermissionGate requiredPermission="admin:analytics">
        {({ role }) => (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold text-white">Finance & Platform Analytics</h1>
              <span className="font-mono text-xs text-indigo-300">
                Server Role: {role}
              </span>
            </div>
            <MetricsOverview dark />
          </div>
        )}
      </AdminPermissionGate>
    </React.Suspense>
  );
}
