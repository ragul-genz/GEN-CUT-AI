"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { AuthShell } from "@/components/shared/auth-shell";
import { LoadingState } from "@/components/shared/loading-state";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { ROUTES } from "@/lib/constants/routes";
import { authService } from "@/services/auth.service";

function GoogleCallbackHandler() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuthenticatedSession } = useAuth();

  const oauthError = searchParams.get("error");
  const code = searchParams.get("code");
  const state = searchParams.get("state");

  const validationError = oauthError
    ? `Google sign-in was canceled or denied (${oauthError}).`
    : !code || !state
      ? "Missing OAuth authorization code or state parameter."
      : null;

  const [asyncError, setAsyncError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (validationError || !code || !state) return;

    let active = true;
    void authService
      .googleCallback(code, state)
      .then((res) => {
        if (!active) return;
        if (res.user && res.access_token) {
          setAuthenticatedSession(res.user, res.access_token);
          router.replace(ROUTES.app.dashboard);
        } else {
          setAsyncError("Unable to finalize Google session.");
        }
      })
      .catch((err) => {
        if (active) {
          setAsyncError(
            err instanceof Error ? err.message : "Google OAuth callback failed."
          );
        }
      });

    return () => {
      active = false;
    };
  }, [code, state, validationError, router, setAuthenticatedSession]);

  const error = validationError ?? asyncError;

  if (error) {
    return (
      <div className="space-y-4">
        <AuthFormBanner variant="error" message={error} />
        <Button asChild className="w-full">
          <Link href={ROUTES.auth.login}>Return to Sign In</Link>
        </Button>
      </div>
    );
  }

  return <LoadingState label="Completing Google authentication..." />;
}

export default function GoogleOAuthCallbackPage() {
  return (
    <AuthShell
      title="Google Sign-In"
      subtitle="Completing your GEN CUT AI session"
    >
      <React.Suspense fallback={<LoadingState label="Verifying OAuth callback..." />}>
        <GoogleCallbackHandler />
      </React.Suspense>
    </AuthShell>
  );
}
