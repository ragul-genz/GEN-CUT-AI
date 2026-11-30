"use client";

import * as React from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { TwoFactorSetupCard } from "@/components/auth/two-factor-setup-card";
import { DesktopSettingsPanel } from "@/components/desktop/desktop-settings-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";

export default function SettingsPage() {
  const { user, signOut } = useAuth();
  const [defaultFps, setDefaultFps] = React.useState("60");
  const [defaultRatio, setDefaultRatio] = React.useState("16:9");
  const [savedPrefs, setSavedPrefs] = React.useState(false);

  function saveDefaults(event: React.FormEvent) {
    event.preventDefault();
    setSavedPrefs(true);
    setTimeout(() => setSavedPrefs(false), 2000);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage account profile, default sequence presets, and two-factor authentication.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" onClick={() => void signOut()}>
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
            <p className="mt-1 font-medium">{user?.fullName ?? "Not Signed In"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--muted-foreground)]">Email</p>
            <p className="mt-1 font-mono text-xs">{user?.email ?? "Sign in required"}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--muted-foreground)]">Role / Plan</p>
            <p className="mt-1 font-mono text-xs uppercase">
              {user?.role ?? "user"} • {user?.planTier ?? "starter"}
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Default Studio Sequence Presets</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveDefaults} className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Default Aspect Ratio
              </label>
              <select
                value={defaultRatio}
                onChange={(e) => setDefaultRatio(e.target.value)}
                className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="16:9">16:9 Widescreen</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:5">4:5 Portrait</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                Default Frame Rate
              </label>
              <select
                value={defaultFps}
                onChange={(e) => setDefaultFps(e.target.value)}
                className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              >
                <option value="24">24 FPS Cinema</option>
                <option value="30">30 FPS Standard</option>
                <option value="60">60 FPS Smooth</option>
              </select>
            </div>

            <Button type="submit" size="sm">
              {savedPrefs ? (
                <>
                  <Check className="h-4 w-4" />
                  Saved
                </>
              ) : (
                "Save Defaults"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>

      <DesktopSettingsPanel />

      <TwoFactorSetupCard />
    </div>
  );
}
