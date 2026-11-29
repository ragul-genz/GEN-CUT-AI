"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  Bell,
  CreditCard,
  Film,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  Palette,
  Plus,
  PlusSquare,
  Scissors,
  Settings,
  ShieldCheck,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { BackendStatusPill } from "@/components/shared/backend-status-pill";
import { BrandLogo } from "@/components/shared/brand-logo";
import { SidebarNav, type NavItem } from "@/components/shared/sidebar-nav";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { isAdminRole } from "@/lib/auth/permissions";
import { ROUTES } from "@/lib/constants/routes";

interface SidebarSection {
  title: string;
  items: NavItem[];
}

const SIDEBAR_SECTIONS: SidebarSection[] = [
  {
    title: "Create",
    items: [
      { label: "Dashboard", href: ROUTES.app.dashboard, icon: LayoutDashboard, exact: true },
      { label: "New Project", href: ROUTES.app.newProject, icon: PlusSquare },
      { label: "My Projects", href: ROUTES.app.projects, icon: FolderKanban },
      { label: "AI Editor", href: ROUTES.app.aiEditor, icon: Scissors },
    ],
  },
  {
    title: "Library",
    items: [
      { label: "Templates", href: ROUTES.app.templates, icon: LayoutTemplate },
      { label: "Brand Kit", href: ROUTES.app.brandKit, icon: Palette },
      { label: "Assets", href: ROUTES.app.assets, icon: Film },
      { label: "Export History", href: ROUTES.app.exports, icon: UploadCloud },
    ],
  },
  {
    title: "Workspace",
    items: [
      { label: "Subscription", href: ROUTES.app.billing, icon: CreditCard },
      { label: "Usage & Credits", href: ROUTES.app.usage, icon: Activity },
      { label: "Team Workspace", href: ROUTES.app.team, icon: Users },
    ],
  },
  {
    title: "Account",
    items: [
      { label: "Notifications", href: ROUTES.app.notifications, icon: Bell, badge: 2 },
      { label: "Help & Support", href: ROUTES.app.support, icon: HelpCircle },
      { label: "Settings", href: ROUTES.app.settings, icon: Settings },
    ],
  },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  async function handleLogout() {
    await signOut();
    router.push(ROUTES.auth.login);
  }

  const sidebarContent = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="space-y-6">
        <div className="flex items-center justify-between px-1">
          <BrandLogo href={ROUTES.app.dashboard} size="sm" />
          {onNavigate ? (
            <button
              type="button"
              onClick={onNavigate}
              className="rounded-lg p-1 text-[var(--muted-foreground)] hover:text-[var(--foreground)] lg:hidden"
              aria-label="Close sidebar"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <div className="space-y-5">
          {SIDEBAR_SECTIONS.map((section) => (
            <div key={section.title} className="space-y-1.5">
              <p className="px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--muted-foreground)]">
                {section.title}
              </p>
              <SidebarNav items={section.items} onNavigate={onNavigate} />
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--foreground)]">
            {user?.planTier.toUpperCase() ?? "STARTER"} PLAN
          </span>
          <span className="font-mono text-[10px] font-semibold text-[var(--brand-primary)]">
            ACTIVE
          </span>
        </div>
        <p className="truncate font-mono text-[11px] text-[var(--muted-foreground)]">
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
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleLogout}
          className="w-full justify-start text-xs text-[var(--muted-foreground)]"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[var(--surface-subtle)]">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] p-4 lg:block">
        {sidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] p-4">
            {sidebarContent(() => setMobileOpen(false))}
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[var(--border)] bg-[var(--surface)] px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] text-[var(--foreground)] lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="hidden text-sm font-medium text-[var(--muted-foreground)] sm:inline">
              Creator Studio Workspace
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <BackendStatusPill />
            <Button asChild variant="outline" size="icon" aria-label="Notifications">
              <Link href={ROUTES.app.notifications}>
                <Bell className="h-4 w-4" />
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href={ROUTES.app.newProject}>
                <Plus className="h-4 w-4" />
                New Project
              </Link>
            </Button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
