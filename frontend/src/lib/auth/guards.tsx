"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROUTES } from "@/lib/constants/routes";
import { hasPermission, type Permission } from "@/lib/auth/permissions";
import { hasRequiredRole } from "@/lib/auth/session";
import { isTauriDesktop } from "@/lib/desktop/tauri-bridge";
import { useAuth } from "@/hooks/use-auth";
import type { UserRole } from "@/types";

interface RoleGuardProps {
  allowedRoles: UserRole[];
  requiredPermission?: Permission;
  children: React.ReactNode;
}

/**
 * Auth-ready client boundary protecting creator and admin views by RBAC role & permission.
 */
export function RoleGuard({
  allowedRoles,
  requiredPermission,
  children,
}: RoleGuardProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const pathname = usePathname();
  const isLocalDesktopRoute =
    isTauriDesktop() &&
    (pathname.startsWith("/app/editor") || pathname.startsWith("/app/settings"));

  if (isLoading) {
    return null;
  }

  if (!isAuthenticated && isLocalDesktopRoute) {
    return <>{children}</>;
  }

  if (!isAuthenticated) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="max-w-md text-center">
          <CardHeader>
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--brand-tint)] text-[var(--brand-primary)]">
              <Lock className="h-5 w-5" />
            </div>
            <CardTitle>Sign in required</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--muted-foreground)]">
              Please authenticate to access your GEN CUT AI workspace.
            </p>
            <Button asChild className="w-full">
              <Link href={ROUTES.auth.login}>Continue to Sign In</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const roleOk = hasRequiredRole(user, allowedRoles);
  const permOk = requiredPermission ? hasPermission(user, requiredPermission) : true;

  if (!roleOk || !permOk) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <Card className="max-w-md text-center">
          <CardHeader>
            <CardTitle>Access restricted</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-[var(--muted-foreground)]">
              Your account role does not have permission to view this area.
            </p>
            <Button asChild variant="outline">
              <Link href={ROUTES.app.dashboard}>Return to Dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
