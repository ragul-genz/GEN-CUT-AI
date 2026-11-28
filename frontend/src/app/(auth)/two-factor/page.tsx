"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { TwoFactorSetupCard } from "@/components/auth/two-factor-setup-card";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";
import { cn } from "@/lib/utils";

function TwoFactorContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { signInDemo, setAuthenticatedSession } = useAuth();

  const challengeToken = searchParams.get("challenge");
  const email = searchParams.get("email") ?? "creator@genzneuralx.ai";

  const [tab, setTab] = React.useState<"verify" | "setup">("verify");
  const [useBackupCode, setUseBackupCode] = React.useState(false);
  const [otpCode, setOtpCode] = React.useState("");
  const [backupCode, setBackupCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    const activeCode = useBackupCode ? backupCode.trim() : otpCode;
    if ((!useBackupCode && activeCode.length !== 6) || (useBackupCode && activeCode.length < 8)) {
      setError(
        useBackupCode
          ? "Enter a valid 8-character recovery backup code (e.g. 7A4F-9C21)."
          : "Enter the 6-digit code from your authenticator app."
      );
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      if (challengeToken) {
        const res = await authService.verifyTwoFactor(activeCode, challengeToken);
        if (res.user && res.access_token) {
          setAuthenticatedSession(res.user, res.access_token);
          router.push(ROUTES.app.dashboard);
          return;
        }
      }
    } catch (err) {
      if (!env.enableMockAuth) {
        setError(err instanceof Error ? err.message : "Invalid authentication code.");
        setSubmitting(false);
        return;
      }
    }

    signInDemo("admin", { email, twoFactorEnabled: true });
    router.push(ROUTES.app.dashboard);
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("verify")}
          className={cn(
            "rounded-md py-1.5 transition-colors",
            tab === "verify"
              ? "bg-[var(--surface)] text-[var(--foreground)] shadow-sm"
              : "text-[var(--muted-foreground)]"
          )}
        >
          Verify 2FA Code
        </button>
        <button
          type="button"
          onClick={() => setTab("setup")}
          className={cn(
            "rounded-md py-1.5 transition-colors",
            tab === "setup"
              ? "bg-[var(--surface)] text-[var(--foreground)] shadow-sm"
              : "text-[var(--muted-foreground)]"
          )}
        >
          Authenticator Setup
        </button>
      </div>

      {tab === "verify" ? (
        <form onSubmit={handleVerify} className="space-y-4">
          <AuthFormBanner
            variant="info"
            message={`Verifying sign-in for ${email}.`}
          />
          {error ? <AuthFormBanner variant="error" message={error} /> : null}

          {!useBackupCode ? (
            <div className="space-y-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                Authenticator 6-Digit Code
              </label>
              <OtpCodeInput value={otpCode} onChange={setOtpCode} disabled={submitting} />
            </div>
          ) : (
            <div className="space-y-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--muted-foreground)]">
                <KeyRound className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                Single-Use Recovery Code
              </label>
              <Input
                value={backupCode}
                onChange={(e) => setBackupCode(e.target.value.toUpperCase())}
                placeholder="XXXX-XXXX"
                className="font-mono tracking-widest"
                required
              />
            </div>
          )}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Verifying..." : "Verify & Continue"}
          </Button>

          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setUseBackupCode((b) => !b);
                setError(null);
              }}
              className="font-medium text-[var(--brand-primary)] hover:underline"
            >
              {useBackupCode ? "Use authenticator code instead" : "Use a recovery backup code"}
            </button>
            <Link
              href={ROUTES.auth.login}
              className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
            >
              Back to login
            </Link>
          </div>
        </form>
      ) : (
        <TwoFactorSetupCard />
      )}
    </div>
  );
}

export default function TwoFactorPage() {
  return (
    <AuthShell
      title="Two-Factor Authentication"
      subtitle="Verify your identity or configure TOTP security"
    >
      <React.Suspense fallback={<div className="text-center text-xs text-[var(--muted-foreground)]">Loading 2FA...</div>}>
        <TwoFactorContent />
      </React.Suspense>
    </AuthShell>
  );
}
