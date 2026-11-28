import Link from "next/link";
import { BrandMark, type BrandSurface } from "@/components/shared/brand-mark";
import { BRAND } from "@/lib/constants/brand";
import { ROUTES } from "@/lib/constants/routes";
import { cn } from "@/lib/utils";

export type BrandLogoVariant = "full" | "stacked" | "icon";

export interface BrandLogoProps {
  href?: string | null;
  variant?: BrandLogoVariant;
  surface?: BrandSurface;
  dark?: boolean;
  showTagline?: boolean;
  showAttribution?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const MARK_SIZE = {
  sm: 28,
  md: 34,
  lg: 48,
} as const;

/**
 * Editorial GEN CUT AI brand lockup with disciplined geometric typography.
 */
export function BrandLogo({
  href = ROUTES.marketing.home,
  variant = "full",
  surface,
  dark = false,
  showTagline = false,
  showAttribution = false,
  size = "md",
  className,
}: BrandLogoProps) {
  const resolvedSurface: BrandSurface = surface ?? (dark ? "dark" : "light");
  const isDark = resolvedSurface === "dark";
  const isMono = resolvedSurface === "mono";

  const wordmarkColor = isMono
    ? "text-current"
    : isDark
      ? "text-white"
      : "text-[#0B0D14]";

  const aiAccentColor = isMono
    ? "text-current opacity-80"
    : isDark
      ? "text-[#818CF8]"
      : "text-[#4B4DFF]";

  const subColor = isMono
    ? "text-current/70"
    : isDark
      ? "text-slate-400"
      : "text-[var(--muted-foreground)]";

  const mark = (
    <BrandMark
      surface={resolvedSurface}
      size={MARK_SIZE[size]}
      className="transition-opacity duration-150 group-hover:opacity-90"
    />
  );

  const content =
    variant === "icon" ? (
      mark
    ) : (
      <span
        className={cn(
          "inline-flex items-center group",
          variant === "stacked" ? "flex-col text-center gap-3" : "flex-row gap-2.5",
          className
        )}
      >
        {mark}
        <span
          className={cn(
            "flex flex-col leading-none",
            variant === "stacked" ? "items-center" : "items-start"
          )}
        >
          <span
            className={cn(
              "inline-flex items-baseline gap-1.5 tracking-[0.16em]",
              size === "lg" ? "text-lg" : size === "sm" ? "text-xs" : "text-sm",
              wordmarkColor
            )}
          >
            <span className="font-bold">GEN CUT</span>
            <span className={cn("font-semibold", aiAccentColor)}>AI</span>
          </span>

          {showTagline ? (
            <span className={cn("mt-1.5 text-[11px] font-medium tracking-wide", subColor)}>
              {BRAND.tagline}
            </span>
          ) : null}

          {showAttribution ? (
            <span
              className={cn(
                "mt-1 text-[9.5px] font-medium uppercase tracking-[0.14em]",
                subColor
              )}
            >
              {BRAND.attribution}
            </span>
          ) : !showTagline ? (
            <span
              className={cn(
                "mt-1 text-[9.5px] font-medium uppercase tracking-[0.14em]",
                subColor
              )}
            >
              {BRAND.company}
            </span>
          ) : null}
        </span>
      </span>
    );

  if (!href) {
    return (
      <span className={cn("inline-flex items-center", variant === "icon" && className)}>
        {content}
      </span>
    );
  }

  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand-primary)]",
        variant === "icon" && className
      )}
      aria-label={`${BRAND.name} — ${BRAND.tagline}`}
    >
      {content}
    </Link>
  );
}
