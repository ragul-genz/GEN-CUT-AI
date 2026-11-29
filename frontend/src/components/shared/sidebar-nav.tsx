"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
  badge?: string | number;
}

interface SidebarNavProps {
  items: NavItem[];
  variant?: "default" | "admin";
  onNavigate?: () => void;
}

export function SidebarNav({
  items,
  variant = "default",
  onNavigate,
}: SidebarNavProps) {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-0.5" aria-label="Sidebar Navigation">
      {items.map((item) => {
        const isActive = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors",
              isActive
                ? variant === "admin"
                  ? "bg-white/10 text-white"
                  : "bg-[var(--brand-tint)] text-[var(--brand-primary)]"
                : variant === "admin"
                  ? "text-slate-400 hover:bg-white/5 hover:text-white"
                  : "text-[var(--muted-foreground)] hover:bg-[var(--surface-subtle)] hover:text-[var(--foreground)]"
            )}
          >
            <span className="flex items-center gap-2.5 truncate">
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </span>
            {item.badge !== undefined ? (
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                  isActive
                    ? "bg-[var(--brand-primary)] text-white"
                    : "bg-[var(--surface-subtle)] text-[var(--muted-foreground)]"
                )}
              >
                {item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
