"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input, type InputProps } from "@/components/ui/input";
import { getPasswordStrength } from "@/lib/auth/schemas";
import { cn } from "@/lib/utils";

interface PasswordInputProps extends Omit<InputProps, "type"> {
  showStrength?: boolean;
}

export const PasswordInput = React.forwardRef<HTMLInputElement, PasswordInputProps>(
  ({ className, showStrength = false, value, ...props }, ref) => {
    const [visible, setVisible] = React.useState(false);
    const stringVal = typeof value === "string" ? value : "";
    const strength = showStrength ? getPasswordStrength(stringVal) : null;

    const barColors = [
      "bg-slate-200",
      "bg-red-500",
      "bg-amber-500",
      "bg-blue-500",
      "bg-emerald-600",
    ];

    return (
      <div className="space-y-2">
        <div className="relative">
          <Input
            ref={ref}
            type={visible ? "text" : "password"}
            value={value}
            className={cn("pr-10", className)}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? "Hide password" : "Show password"}
            className="absolute inset-y-0 right-0 flex items-center px-3 text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
          >
            {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>

        {showStrength && strength && strength.score > 0 ? (
          <div className="space-y-1">
            <div className="grid grid-cols-4 gap-1">
              {[1, 2, 3, 4].map((level) => (
                <div
                  key={level}
                  className={cn(
                    "h-1 rounded-full transition-colors",
                    strength.score >= level ? barColors[strength.score] : "bg-[var(--border)]"
                  )}
                />
              ))}
            </div>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              Password strength: <span className="font-medium text-[var(--foreground)]">{strength.label}</span>
            </p>
          </div>
        ) : null}
      </div>
    );
  }
);
PasswordInput.displayName = "PasswordInput";
