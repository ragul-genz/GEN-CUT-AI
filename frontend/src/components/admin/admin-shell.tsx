"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  Cpu,
  LayoutDashboard,
  LogOut,
  Users,
} from "lucide-react";
import { BackendStatusPill } from "@/components/shared/backend-status-pill";
import { BrandLogo } from "@/components/shared/brand-logo";
import { SidebarNav, type NavItem } from "@/components/shared/sidebar-nav";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import {
  ROLE_LABELS,
  roleHasPermission,
  type Permission,
} from "@/lib/auth/permissions";
import { ROUTES } from "@/lib/constants/routes";
import type { UserRole } from "@/types";

interface AdminNavEntry extends NavItem {
  permission: Permission;
}

const ADMIN_NAV: AdminNavEntry[] = [
  { label: "Ops Overview", href: ROUTES.admin.overview, icon: LayoutDashboard, exact: true, permission: "admin:read" },
  { label: "Users & Plans", href: ROUTES.admin.users, icon: Users, permission: "admin:users:read" },
  { label: "FFmpeg / Celery Jobs", href: ROUTES.admin.jobs, icon: Cpu, permission: "admin:jobs:read" },
  { label: "Finance & Analytics", href: ROUTES.admin.analytics, icon: BarChart3, permission: "admin:analytics" },
];

export function AdminShell({
  children,
  serverRole,
  serverEmail,
}: {
  children: React.ReactNode;
  serverRole: UserRole;
  serverEmail: string;
}) {
  const router = useRouter();
  const { signOut } = useAuth();

  const visibleNav = ADMIN_NAV.filter((item) =>
    roleHasPermission(serverRole, item.permission)
  );

  async function handleLogout() {
    await signOut();
    router.push(ROUTES.auth.login);
  }

  return (
    <div className="flex min-h-screen bg-[#0b0c12] text-slate-100">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-slate-800 bg-[#11131c] p-5 lg:flex">
        <div className="space-y-8">
          <BrandLogo href={ROUTES.admin.overview} dark />
          <SidebarNav items={visibleNav} variant="admin" />
        </div>

        <div className="space-y-3 rounded-xl border border-slate-800 bg-[#181b28] p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300">
              <Activity className="h-3.5 w-3.5" />
              <span>{ROLE_LABELS[serverRole]}</span>
            </div>
            <p className="truncate font-mono text-[11px] text-slate-400">
              {serverEmail}
            </p>
          </div>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="w-full border-slate-700 text-slate-200 hover:bg-white/10"
          >
            <Link href={ROUTES.app.dashboard}>Switch to Creator App</Link>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleLogout}
            className="w-full justify-start text-xs text-slate-400 hover:bg-white/5 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </Button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-800 bg-[#11131c] px-6">
          <span className="text-sm font-semibold tracking-wide text-slate-200">
            Internal Admin & Render Operations
          </span>
          <BackendStatusPill />
        </header>
        <main className="flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
