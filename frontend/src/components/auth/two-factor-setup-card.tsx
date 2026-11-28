"use client";

import * as React from "react";
import { Check, Copy, KeyRound, ShieldCheck } from "lucide-react";
import { AuthFormBanner } from "@/components/auth/auth-form-banner";
import { OtpCodeInput } from "@/components/auth/otp-code-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const DEMO_SECRET = "GENCUTNEURALX2FA";
const DEMO_BACKUP_CODES = [
  "7A4F-9C21",
  "3B8D-1E64",
  "9F02-4A7C",
  "5D18-8E3B",
  "2C6A-7F90",
  "8E41-3D52",
  "6B93-0C14",
  "4A7E-5B89",
];

interface TwoFactorSetupCardProps {
  onEnabled?: () => void;
}

export function TwoFactorSetupCard({ onEnabled }: TwoFactorSetupCardProps) {
  const [enabled, setEnabled] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [copiedKey, setCopiedKey] = React.useState(false);
  const [copiedCodes, setCopiedCodes] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<{
    variant: "error" | "success";
    message: string;
  } | null>(null);

  function copySecret() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(DEMO_SECRET);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    }
  }

  function copyRecoveryCodes() {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(DEMO_BACKUP_CODES.join("\n"));
      setCopiedCodes(true);
      setTimeout(() => setCopiedCodes(false), 2000);
    }
  }

  function handleActivate(event: React.FormEvent) {
    event.preventDefault();
    if (code.length !== 6) {
      setStatusMessage({
        variant: "error",
        message: "Enter the 6-digit verification code from your authenticator app.",
      });
      return;
    }
    setEnabled(true);
    setStatusMessage({
      variant: "success",
      message: "Two-factor authentication is now enabled for your GEN CUT AI account.",
    });
    onEnabled?.();
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[var(--brand-primary)]" />
            Two-Factor Authentication (TOTP)
          </CardTitle>
          <p className="text-xs text-[var(--muted-foreground)]">
            Protect your projects and billing access with an authenticator app.
          </p>
        </div>
        <Badge variant={enabled ? "success" : "outline"}>
          {enabled ? "Enabled" : "Not Enabled"}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-5">
        {statusMessage ? (
          <AuthFormBanner
            variant={statusMessage.variant}
            message={statusMessage.message}
          />
        ) : null}

        {!enabled ? (
          <form onSubmit={handleActivate} className="space-y-5">
            <div className="grid gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 sm:grid-cols-[120px_1fr] sm:items-center">
              {/* Clean SVG Authenticator Matrix Grid */}
              <div className="flex h-28 w-28 items-center justify-center rounded-lg border border-[var(--border)] bg-white p-2">
                <svg viewBox="0 0 36 36" className="h-full w-full" aria-label="Authenticator QR Placeholder">
                  <rect x="2" y="2" width="10" height="10" fill="#0B0D14" />
                  <rect x="4" y="4" width="6" height="6" fill="#FFFFFF" />
                  <rect x="5.5" y="5.5" width="3" height="3" fill="#0B0D14" />
                  <rect x="24" y="2" width="10" height="10" fill="#0B0D14" />
                  <rect x="26" y="4" width="6" height="6" fill="#FFFFFF" />
                  <rect x="27.5" y="5.5" width="3" height="3" fill="#0B0D14" />
                  <rect x="2" y="24" width="10" height="10" fill="#0B0D14" />
                  <rect x="4" y="26" width="6" height="6" fill="#FFFFFF" />
                  <rect x="5.5" y="27.5" width="3" height="3" fill="#0B0D14" />
                  <rect x="15" y="4" width="3" height="3" fill="#4B4DFF" />
                  <rect x="19" y="8" width="3" height="3" fill="#0B0D14" />
                  <rect x="15" y="15" width="6" height="6" fill="#4B4DFF" />
                  <rect x="4" y="16" width="4" height="4" fill="#0B0D14" />
                  <rect x="25" y="17" width="4" height="4" fill="#0B0D14" />
                  <rect x="16" y="26" width="4" height="4" fill="#0B0D14" />
                  <rect x="24" y="25" width="6" height="6" fill="#6D3DFF" />
                </svg>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold">
                  1. Scan with 1Password, Google Authenticator, or Authy
                </p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Or enter this manual setup key:
                </p>
                <div className="flex items-center gap-2">
                  <code className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-xs font-semibold">
                    {DEMO_SECRET}
                  </code>
                  <Button type="button" variant="outline" size="sm" onClick={copySecret}>
                    {copiedKey ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedKey ? "Copied" : "Copy"}
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-medium text-[var(--muted-foreground)]">
                2. Enter 6-digit verification code to confirm
              </label>
              <OtpCodeInput value={code} onChange={setCode} />
            </div>

            <Button type="submit" className="w-full">
              Enable Two-Factor Authentication
            </Button>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                  <KeyRound className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                  Recovery Backup Codes
                </span>
                <Button type="button" variant="outline" size="sm" onClick={copyRecoveryCodes}>
                  {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedCodes ? "Copied" : "Copy All"}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {DEMO_BACKUP_CODES.map((bk) => (
                  <code
                    key={bk}
                    className="rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-center font-mono text-xs"
                  >
                    {bk}
                  </code>
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setEnabled(false);
                setCode("");
                setStatusMessage(null);
              }}
            >
              Disable 2FA
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
