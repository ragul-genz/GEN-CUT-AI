"use client";

import * as React from "react";
import Link from "next/link";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { forgotPasswordSchema } from "@/lib/auth/schemas";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";

export default function ForgotPasswordPage() {
  const [email, setEmail] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const [resetToken, setResetToken] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Enter a valid email address.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const res = await authService.forgotPassword(email);
      setResetToken(res.dev_token ?? null);
      setSent(true);
    } catch {
      if (env.enableMockAuth) {
        setResetToken("demo-reset-token");
        setSent(true);
      } else {
        setError("Unable to process password reset right now.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Forgot your password?"
      subtitle="Enter your account email and we will send a secure reset link"
    >
      {sent ? (
        <div className="space-y-4">
          <AuthFormBanner
            variant="success"
            message={`If an account exists for ${email}, password reset instructions have been sent.`}
          />
          {resetToken ? (
            <Button asChild variant="outline" className="w-full">
              <Link href={`${ROUTES.auth.resetPassword}?token=${encodeURIComponent(resetToken)}`}>
                Continue to Reset Password
              </Link>
            </Button>
          ) : null}
          <Button asChild className="w-full">
            <Link href={ROUTES.auth.login}>Return to Sign In</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {error ? <AuthFormBanner variant="error" message={error} /> : null}
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--muted-foreground)]">
              Account Email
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
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Sending..." : "Send Reset Link"}
          </Button>
        </form>
      )}

      <p className="text-center text-xs text-[var(--muted-foreground)]">
        <Link
          href={ROUTES.auth.login}
          className="font-semibold text-[var(--brand-primary)] hover:underline"
        >
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}
