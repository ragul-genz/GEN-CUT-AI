"use client";

import * as React from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";

function WorkspaceLayoutInner({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isFullScreenEditor =
    pathname.startsWith("/app/editor") && Boolean(searchParams.get("projectId"));

  if (isFullScreenEditor) {
    return <>{children}</>;
  }

  return <DashboardShell>{children}</DashboardShell>;
}

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <React.Suspense fallback={<>{children}</>}>
      <WorkspaceLayoutInner>{children}</WorkspaceLayoutInner>
    </React.Suspense>
  );
}
