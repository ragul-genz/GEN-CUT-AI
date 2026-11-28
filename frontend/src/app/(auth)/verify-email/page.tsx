"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const email = searchParams.get("email") ?? "creator@genzneuralx.ai";
  const token = searchParams.get("token");

  const [code, setCode] = React.useState("");
  const [verified, setVerified] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [info, setInfo] = React.useState<string | null>(null);
  const [cooldown, setCooldown] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    if (!token && code.length !== 6) {
      setError("Enter the 6-digit verification code sent to your inbox.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      await authService.verifyEmail({
        email,
        token: token ?? undefined,
        code: code.length === 6 ? code : undefined,
      });
      setVerified(true);
    } catch (err) {
      if (env.enableMockAuth) {
        setVerified(true);
      } else {
        setError(err instanceof Error ? err.message : "Invalid verification code.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResend() {
    setError(null);
    setCooldown(60);
    try {
      await authService.resendVerification(email);
      setInfo(`A new verification code was sent to ${email}.`);
    } catch {
      if (env.enableMockAuth) {
        setInfo(`Verification code re-sent to ${email} (dev mode).`);
      } else {
        setError("Could not resend verification email.");
      }
    }
  }

  if (verified) {
    return (
      <div className="space-y-4 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/10 text-[var(--success)]">
          <MailCheck className="h-5 w-5" />
        </div>
        <AuthFormBanner
          variant="success"
          message={`${email} is verified and ready for studio access.`}
        />
        <div className="grid gap-2">
          <Button asChild className="w-full">
            <Link href={ROUTES.app.dashboard}>Open Creator Workspace</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link href={ROUTES.auth.twoFactor}>Configure Two-Factor Auth</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleVerify} className="space-y-4">
      <AuthFormBanner
        variant="info"
        message={`Enter the 6-digit verification code sent to ${email}.`}
      />
      {error ? <AuthFormBanner variant="error" message={error} /> : null}
      {info ? <AuthFormBanner variant="success" message={info} /> : null}

      <div className="space-y-2">
        <label className="text-xs font-medium text-[var(--muted-foreground)]">
          6-Digit Verification Code
        </label>
        <OtpCodeInput value={code} onChange={setCode} disabled={submitting} />
      </div>

      <Button type="submit" className="w-full" disabled={submitting}>
        {submitting ? "Verifying..." : token ? "Confirm Email Address" : "Verify Email"}
      </Button>

      <div className="flex items-center justify-between pt-1 text-xs">
        <button
          type="button"
          onClick={handleResend}
          disabled={cooldown > 0}
          className="font-medium text-[var(--brand-primary)] hover:underline disabled:opacity-50"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : "Resend verification code"}
        </button>
        <Link
          href={ROUTES.auth.login}
          className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
        >
          Change account
        </Link>
      </div>
    </form>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell
      title="Verify your email"
      subtitle="Confirm your email address to unlock cloud rendering and exports"
    >
      <React.Suspense fallback={<div className="text-center text-xs text-[var(--muted-foreground)]">Loading verification...</div>}>
        <VerifyEmailContent />
      </React.Suspense>
    </AuthShell>
  );
}
