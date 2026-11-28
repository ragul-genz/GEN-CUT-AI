"use client";

import Link from "next/link";
import { TwoFactorSetupCard } from "@/components/auth/two-factor-setup-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";

export default function SettingsPage() {
  const { user, signOut } = useAuth();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Workspace & Security Settings</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage account security, two-factor authentication, and session access.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" onClick={signOut}>
          <Link href={ROUTES.auth.login}>Sign Out</Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Account Profile</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-[var(--muted-foreground)]">Name</p>
            <p className="mt-1 font-medium">{user?.fullName ?? "Alex Rivera"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--muted-foreground)]">Email</p>
            <p className="mt-1 font-mono text-xs">{user?.email ?? "creator@genzneuralx.ai"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--muted-foreground)]">Role / Plan</p>
            <p className="mt-1 font-mono text-xs uppercase">
              {user?.role ?? "user"} • {user?.planTier ?? "starter"}
            </p>
          </div>
        </CardContent>
      </Card>

      <TwoFactorSetupCard />
    </div>
  );
}
