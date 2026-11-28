"use client";

import Link from "next/link";
import {
  CreditCard,
  Film,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { BackendStatusPill } from "@/components/shared/backend-status-pill";
import { BrandLogo } from "@/components/shared/brand-logo";
import { SidebarNav, type NavItem } from "@/components/shared/sidebar-nav";
import { Button } from "@/components/ui/button";
import { isAdminRole } from "@/lib/auth/permissions";
import { ROUTES } from "@/lib/constants/routes";
import { useAuth } from "@/hooks/use-auth";

const DASHBOARD_NAV: NavItem[] = [
  { label: "Overview", href: ROUTES.app.dashboard, icon: LayoutDashboard, exact: true },
  { label: "Projects", href: ROUTES.app.projects, icon: FolderKanban },
  { label: "Media Assets", href: ROUTES.app.assets, icon: Film },
  { label: "Billing & Credits", href: ROUTES.app.billing, icon: CreditCard },
  { label: "Settings", href: ROUTES.app.settings, icon: Settings },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();

  return (
    <div className="flex min-h-screen bg-[var(--surface-subtle)]">
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[var(--border)] bg-[var(--surface)] p-5 lg:flex">
        <div className="space-y-8">
          <BrandLogo href={ROUTES.app.dashboard} />
          <SidebarNav items={DASHBOARD_NAV} />
        </div>

        <div className="space-y-3 rounded-2xl bg-[var(--surface-subtle)] p-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--foreground)]">
              {user?.planTier.toUpperCase() ?? "STARTER"} PLAN
            </span>
            <span className="text-[var(--brand-primary)]">Active</span>
          </div>
          <p className="text-xs text-[var(--muted-foreground)]">
            {user?.email ?? "creator@genzneuralx.ai"}
          </p>
          {isAdminRole(user?.role) ? (
            <Button asChild variant="outline" size="sm" className="w-full">
              <Link href={ROUTES.admin.overview}>
                <ShieldCheck className="h-3.5 w-3.5" />
                Admin Console
              </Link>
            </Button>
          ) : null}
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="w-full justify-start text-xs text-[var(--muted-foreground)]"
            onClick={signOut}
          >
            <Link href={ROUTES.auth.login}>
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </Link>
          </Button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-6">
          <div className="flex items-center gap-3 lg:hidden">
            <BrandLogo href={ROUTES.app.dashboard} />
          </div>
          <div className="hidden text-sm text-[var(--muted-foreground)] lg:block">
            Creator Workspace
          </div>
          <div className="flex items-center gap-3">
            <BackendStatusPill />
            <Button asChild variant="gradient" size="sm">
              <Link href={ROUTES.app.editor("demo-project")}>
                <Plus className="h-4 w-4" />
                Open Editor
              </Link>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
