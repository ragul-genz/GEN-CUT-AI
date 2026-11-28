import * as React from "react";
import { AdminPermissionGate } from "@/components/admin/admin-permission-gate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function AdminJobsPage() {
  return (
    <React.Suspense fallback={null}>
      <AdminPermissionGate requiredPermission="admin:jobs:read">
        {({ role }) => (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <h1 className="text-2xl font-bold text-white">FFmpeg & Celery Render Queue</h1>
              <span className="font-mono text-xs text-indigo-300">
                Server Role: {role}
              </span>
            </div>
            <Card className="border-slate-800 bg-[#12141f] text-slate-100">
              <CardHeader>
                <CardTitle>Job Telemetry</CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-400">
                Protected by server-side RBAC (`admin:jobs:read`). Accessible to Super Admin, Admin, and Support.
              </CardContent>
            </Card>
          </div>
        )}
      </AdminPermissionGate>
    </React.Suspense>
  );
}
