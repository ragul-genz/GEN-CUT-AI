"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { resetPasswordSchema } from "@/lib/auth/schemas";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";

function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? (env.enableMockAuth ? "demo-reset-token" : "");

  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [completed, setCompleted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!token) {
      setError("Reset token is missing or expired. Request a new password reset link.");
      return;
    }

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please review your new password.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      await authService.resetPassword(token, password);
      setCompleted(true);
    } catch (err) {
      if (env.enableMockAuth && token === "demo-reset-token") {
        setCompleted(true);
      } else {
        setError(err instanceof Error ? err.message : "Could not reset password.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (completed) {
    return (
      <div className="space-y-4">
        <AuthFormBanner
          variant="success"
          message="Your password has been updated. You can now sign in with your new credentials."
        />
        <Button asChild className="w-full">
          <Link href={ROUTES.auth.login}>Sign In Now</Link>
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!token ? (
        <AuthFormBanner
          variant="error"
          message="Missing reset token. Please request a fresh password reset email."
        />
      ) : null}
      {error ? <AuthFormBanner variant="error" message={error} /> : null}

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-[var(--muted-foreground)]">
          New Password
        </label>
        <PasswordInput
          showStrength
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Minimum 8 characters, 1 uppercase, 1 number"
          autoComplete="new-password"
          required
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-xs font-medium text-[var(--muted-foreground)]">
          Confirm New Password
        </label>
        <PasswordInput
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Re-enter your new password"
          autoComplete="new-password"
          required
        />
      </div>

      <Button type="submit" className="w-full" disabled={submitting || !token}>
        {submitting ? "Updating password..." : "Update Password"}
      </Button>
    </form>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong password for your GEN CUT AI account"
    >
      <React.Suspense fallback={<div className="text-center text-xs text-[var(--muted-foreground)]">Loading reset form...</div>}>
        <ResetPasswordForm />
      </React.Suspense>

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
