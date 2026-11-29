"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardCheck, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/lib/constants/routes";
import type { EditingPlanStep } from "@/services/analysis.service";

interface EditingPlanPanelProps {
  projectId: string;
  planItems: EditingPlanStep[];
  onChangePlan: React.Dispatch<React.SetStateAction<EditingPlanStep[]>>;
  approvalNotes: string;
  onChangeNotes: (notes: string) => void;
  approved: boolean;
  approvedAt: string | null;
  approving: boolean;
  onApprove: () => void;
}

export function EditingPlanPanel({
  projectId,
  planItems,
  onChangePlan,
  approvalNotes,
  onChangeNotes,
  approved,
  approvedAt,
  approving,
  onApprove,
}: EditingPlanPanelProps) {
  const includedCount = planItems.filter((item) => item.included).length;
  const totalDuration = planItems
    .filter((item) => item.included)
    .reduce((sum, item) => sum + Number(item.duration_seconds || 0), 0);

  function toggleStep(id: string) {
    onChangePlan((prev) =>
      prev.map((item) => (item.id === id ? { ...item, included: !item.included } : item))
    );
  }

  function updateActionText(id: string, value: string) {
    onChangePlan((prev) =>
      prev.map((item) => (item.id === id ? { ...item, action: value } : item))
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2">
            <ListChecks className="h-4 w-4 text-[var(--brand-primary)]" />
            AI Editing Plan
          </CardTitle>
          <p className="mt-1 text-xs text-[var(--muted-foreground)]">
            Review steps, toggle cuts or adjust action notes, then approve before launching the timeline editor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="font-mono">
            {includedCount}/{planItems.length} steps • {totalDuration.toFixed(1)}s
          </Badge>
          {approved ? (
            <Badge variant="success">
              <CheckCircle2 className="h-3 w-3" />
              Approved
            </Badge>
          ) : (
            <Badge variant="warning">Pending Approval</Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Structured Plan Rows */}
        <div className="space-y-3">
          {planItems.map((step, index) => (
            <div
              key={step.id}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-xs transition-opacity"
              style={{ opacity: step.included ? 1 : 0.52 }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
                <div className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Include plan step ${index + 1}`}
                    checked={step.included}
                    onChange={() => toggleStep(step.id)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                  <span className="font-mono font-bold text-[var(--brand-primary)]">
                    {step.timestamp}
                  </span>
                  <Badge variant="outline" className="font-mono">
                    {step.source_clip}
                  </Badge>
                </div>

                <Badge variant="default" className="font-mono">
                  Duration: {Number(step.duration_seconds).toFixed(1)}s
                </Badge>
              </div>

              <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                <div className="lg:col-span-2 space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    Action
                  </p>
                  <Input
                    value={step.action}
                    onChange={(e) => updateActionText(step.id, e.target.value)}
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    Transition
                  </p>
                  <p className="font-medium">{step.transition}</p>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    B-roll Recommendation
                  </p>
                  <p className="text-[var(--muted-foreground)]">{step.broll_recommendation}</p>
                </div>

                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted-foreground)]">
                    Effects
                  </p>
                  <p className="text-[var(--muted-foreground)]">{step.effects}</p>
                </div>
              </div>

              <div className="mt-2.5 rounded-lg bg-[var(--surface-subtle)] px-3 py-2 text-[11px]">
                <span className="font-semibold">Audio instruction: </span>
                <span className="text-[var(--muted-foreground)]">{step.audio_instruction}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Review Notes & Approval Action */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--muted-foreground)]">
              Reviewer Approval Notes (Optional)
            </label>
            <Input
              value={approvalNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="e.g., Approved pacing and B-roll timing; tighten transition #2 in studio..."
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-xs text-[var(--muted-foreground)]">
              {approved && approvedAt
                ? `Approved on ${new Date(approvedAt).toLocaleString()}`
                : `${includedCount} selected steps ready for approval`}
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="gradient"
                disabled={approving || includedCount === 0}
                onClick={onApprove}
              >
                <ClipboardCheck className="h-4 w-4" />
                {approving ? "Saving Approval..." : approved ? "Re-Approve Plan" : "Approve Editing Plan"}
              </Button>

              <Button asChild type="button" variant={approved ? "default" : "outline"}>
                <Link href={ROUTES.app.editor(projectId)}>
                  Open AI Editor
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
