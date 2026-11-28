"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { loginSchema } from "@/lib/auth/schemas";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";

export default function LoginPage() {
  const router = useRouter();
  const { signInDemo, setAuthenticatedSession } = useAuth();

  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [requireTwoFactorDemo, setRequireTwoFactorDemo] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check your login details.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const res = await authService.login({ email, password });
      if (res.requires_two_factor && res.challenge_token) {
        router.push(
          `${ROUTES.auth.twoFactor}?challenge=${encodeURIComponent(res.challenge_token)}&email=${encodeURIComponent(email)}`
        );
        return;
      }
      if (res.user && res.access_token) {
        setAuthenticatedSession(res.user, res.access_token);
        router.push(ROUTES.app.dashboard);
        return;
      }
    } catch (err) {
      if (!env.enableMockAuth) {
        setError(err instanceof Error ? err.message : "Unable to sign in.");
        setSubmitting(false);
        return;
      }
    }

    // Local dev mock fallback when backend API is offline
    if (requireTwoFactorDemo) {
      router.push(`${ROUTES.auth.twoFactor}?email=${encodeURIComponent(email)}`);
      return;
    }

    signInDemo("admin", { email });
    router.push(ROUTES.app.dashboard);
  }

  return (
    <AuthShell
      title="Sign in to GEN CUT AI"
      subtitle="Access your studio projects, timeline editor, and render queue"
    >
      <div className="space-y-4">
        <GoogleAuthButton mode="signin" />

        <div className="relative flex items-center py-1">
          <div className="w-full border-t border-[var(--border)]" />
          <span className="shrink-0 px-3 text-[11px] uppercase tracking-wider text-[var(--muted-foreground)]">
            or email
          </span>
          <div className="w-full border-t border-[var(--border)]" />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {error ? <AuthFormBanner variant="error" message={error} /> : null}

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            Work Email
          </label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="creator@genzneuralx.ai"
            autoComplete="email"
            required
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[var(--muted-foreground)]">
              Password
            </label>
            <Link
              href={ROUTES.auth.forgotPassword}
              className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordInput
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            autoComplete="current-password"
            required
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-[var(--muted-foreground)]">
          <input
            type="checkbox"
            checked={requireTwoFactorDemo}
            onChange={(e) => setRequireTwoFactorDemo(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
          />
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
          Require 2FA verification step on sign-in
        </label>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Signing in..." : "Sign In"}
        </Button>
      </form>

      <div className="space-y-2 border-t border-[var(--border)] pt-4 text-center text-xs text-[var(--muted-foreground)]">
        <p>
          New to GEN CUT AI?{" "}
          <Link
            href={ROUTES.auth.register}
            className="font-semibold text-[var(--brand-primary)] hover:underline"
          >
            Create an account
          </Link>
        </p>
        <p>
          Need to verify your email?{" "}
          <Link
            href={ROUTES.auth.verifyEmail}
            className="font-medium text-[var(--foreground)] hover:underline"
          >
            Verify email
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
