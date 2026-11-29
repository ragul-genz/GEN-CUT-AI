"use client";

import * as React from "react";
import { CheckCircle2, HelpCircle, Keyboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

const SHORTCUTS = [
  { keys: "Space", action: "Play / Pause Program Monitor" },
  { keys: "J / K / L", action: "Shuttle Reverse / Stop / Forward" },
  { keys: "C", action: "Razor Blade Cut at Playhead" },
  { keys: "Cmd/Ctrl + Z", action: "Undo Timeline Edit" },
];

export default function HelpAndSupportPage() {
  const [subject, setSubject] = React.useState("");
  const [details, setDetails] = React.useState("");
  const [submitted, setSubmitted] = React.useState(false);

  function handleTicket(event: React.FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    setSubject("");
    setDetails("");
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Help & Support</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Studio shortcuts, troubleshooting guides, and direct engineering support.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Keyboard className="h-4 w-4 text-[var(--brand-primary)]" />
              Studio Keyboard Shortcuts
            </CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border)]">
            {SHORTCUTS.map((s) => (
              <div key={s.keys} className="flex items-center justify-between py-3 text-xs">
                <span className="text-[var(--muted-foreground)]">{s.action}</span>
                <kbd className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 font-mono font-semibold">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <HelpCircle className="h-4 w-4 text-[var(--brand-primary)]" />
              Submit Support Request
            </CardTitle>
          </CardHeader>
          <CardContent>
            {submitted ? (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <CheckCircle2 className="h-7 w-7 text-[var(--success)]" />
                <p className="text-sm font-semibold">Support Ticket Logged</p>
                <p className="text-xs text-[var(--muted-foreground)]">
                  Our Support team has received your ticket and will respond shortly.
                </p>
                <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>
                  New Ticket
                </Button>
              </div>
            ) : (
              <form onSubmit={handleTicket} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--muted-foreground)]">
                    Subject
                  </label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="e.g., 4K ProRes export stall on job_9829"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-[var(--muted-foreground)]">
                    Description
                  </label>
                  <textarea
                    rows={4}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="Describe the issue or share the job ID..."
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-sm focus-visible:border-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-tint)]"
                    required
                  />
                </div>
                <Button type="submit" className="w-full">
                  Submit Ticket
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
