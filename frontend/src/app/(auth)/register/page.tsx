"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { GoogleAuthButton } from "@/components/auth/google-auth-button";
import { PasswordInput } from "@/components/auth/password-input";
import { AuthShell } from "@/components/shared/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { registerSchema } from "@/lib/auth/schemas";
import { ROUTES } from "@/lib/constants/routes";
import { env } from "@/lib/env";
import { authService } from "@/services/auth.service";

export default function RegisterPage() {
  const router = useRouter();
  const { signInDemo, setAuthenticatedSession } = useAuth();

  const [fullName, setFullName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [acceptTerms, setAcceptTerms] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
      acceptTerms,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Please check your registration details.");
      return;
    }

    setError(null);
    setSubmitting(true);

    try {
      const res = await authService.register({
        full_name: fullName,
        email,
        password,
      });
      if (res.user && res.access_token) {
        setAuthenticatedSession(res.user, res.access_token);
      }
      const tokenParam = res.verification_token
        ? `&token=${encodeURIComponent(res.verification_token)}`
        : "";
      router.push(`${ROUTES.auth.verifyEmail}?email=${encodeURIComponent(email)}${tokenParam}`);
      return;
    } catch (err) {
      if (!env.enableMockAuth) {
        setError(err instanceof Error ? err.message : "Registration failed.");
        setSubmitting(false);
        return;
      }
    }

    signInDemo("user", { fullName, email, emailVerified: false });
    router.push(`${ROUTES.auth.verifyEmail}?email=${encodeURIComponent(email)}`);
  }

  return (
    <AuthShell
      title="Create your GEN CUT AI account"
      subtitle="Every Frame. Perfectly Crafted."
    >
      <div className="space-y-4">
        <GoogleAuthButton mode="signup" />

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
            Full Name
          </label>
          <Input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Alex Rivera"
            autoComplete="name"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            Work Email
          </label>
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alex@studio.io"
            autoComplete="email"
            required
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[var(--muted-foreground)]">
            Password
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
            Confirm Password
          </label>
          <PasswordInput
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            placeholder="Re-enter your password"
            autoComplete="new-password"
            required
          />
        </div>

        <label className="flex items-start gap-2 text-xs text-[var(--muted-foreground)]">
          <input
            type="checkbox"
            checked={acceptTerms}
            onChange={(e) => setAcceptTerms(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 rounded accent-[var(--brand-primary)]"
          />
          <span>
            I agree to the{" "}
            <Link href={ROUTES.marketing.terms} className="underline hover:text-[var(--foreground)]">
              Terms of Service
            </Link>{" "}
            and{" "}
            <Link href={ROUTES.marketing.privacy} className="underline hover:text-[var(--foreground)]">
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? "Creating account..." : "Create Account"}
        </Button>
      </form>

      <p className="text-center text-xs text-[var(--muted-foreground)]">
        Already have an account?{" "}
        <Link
          href={ROUTES.auth.login}
          className="font-semibold text-[var(--brand-primary)] hover:underline"
        >
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
