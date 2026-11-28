import * as React from "react";
import { cn } from "@/lib/utils";

export type BrandSurface = "light" | "dark" | "mono";

export interface BrandMarkProps {
  surface?: BrandSurface;
  framed?: boolean;
  size?: number;
  className?: string;
}

/**
 * GEN CUT AI Precision Emblem:
 * Architectural cinema crop brackets + matte obsidian sphere + clean blue/purple
 * orbital arcs + surgical negative-space blade cut (no neon glow effects).
 */
export function BrandMark({
  surface = "light",
  framed = false,
  size = 36,
  className,
}: BrandMarkProps) {
  const uid = React.useId().replace(/:/g, "");
  const isMono = surface === "mono";
  const isDark = surface === "dark";

  const frameStroke = isMono
    ? "currentColor"
    : isDark
      ? "#DCE2EE"
      : "#11131C";

  const sphereFill = isMono ? "currentColor" : `url(#${uid}-sphere)`;
  const sphereStroke = isMono
    ? "none"
    : isDark
      ? "rgba(255, 255, 255, 0.14)"
      : "rgba(17, 19, 28, 0.12)";

  const svg = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="GEN CUT AI Emblem"
      className={cn("shrink-0 select-none", !framed && className)}
    >
      <defs>
        <radialGradient id={`${uid}-sphere`} cx="34%" cy="28%" r="68%">
          <stop offset="0%" stopColor="#24283B" />
          <stop offset="55%" stopColor="#0E1018" />
          <stop offset="100%" stopColor="#06070B" />
        </radialGradient>

        <linearGradient id={`${uid}-blue-arc`} x1="12" y1="38" x2="52" y2="16" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#4B4DFF" />
        </linearGradient>

        <linearGradient id={`${uid}-purple-arc`} x1="52" y1="26" x2="12" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#4B4DFF" />
        </linearGradient>

        <mask id={`${uid}-blade-slice`}>
          <rect x="0" y="0" width="64" height="64" fill="white" />
          <line
            x1="15.5"
            y1="48.5"
            x2="48.5"
            y2="15.5"
            stroke="black"
            strokeWidth="3.2"
            strokeLinecap="butt"
          />
        </mask>
      </defs>

      {/* Architectural Cinema Frame Crop Marks */}
      <g
        stroke={frameStroke}
        strokeWidth="2.6"
        strokeLinecap="square"
        strokeLinejoin="miter"
      >
        <path d="M 8 20 V 10 H 18" />
        <path d="M 46 10 H 56 V 20" />
        <path d="M 56 44 V 54 H 46" />
        <path d="M 18 54 H 8 V 44" />
      </g>

      {/* Matte Obsidian Core Bisected by Precision Cut */}
      <g mask={`url(#${uid}-blade-slice)`}>
        <circle
          cx="32"
          cy="32"
          r="14"
          fill={sphereFill}
          stroke={sphereStroke}
          strokeWidth="1"
        />
      </g>

      {/* Blue Orbital Arc */}
      <path
        d="M 12 37 C 13 21 26.5 12.5 42.5 16.5 C 47.5 17.8 51.2 21 52.5 24.5 C 46.5 19.2 34 17.2 23 23 C 17.5 26 14.5 31 12 37 Z"
        fill={isMono ? "currentColor" : `url(#${uid}-blue-arc)`}
      />

      {/* Purple Orbital Arc */}
      <path
        d="M 52 27 C 51 43 37.5 51.5 21.5 47.5 C 16.5 46.2 12.8 43 11.5 39.5 C 17.5 44.8 30 46.8 41 41 C 46.5 38 49.5 33 52 27 Z"
        fill={isMono ? "currentColor" : `url(#${uid}-purple-arc)`}
      />

      {/* Crisp Razor Cut Edge */}
      {!isMono && (
        <line
          x1="17"
          y1="47"
          x2="47"
          y2="17"
          stroke={isDark ? "#E2E8F0" : "#4B4DFF"}
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.85"
        />
      )}
    </svg>
  );

  if (!framed) {
    return svg;
  }

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-xl p-1.5",
        isDark
          ? "border border-[#222638] bg-[#0B0C12]"
          : isMono
            ? "border border-current/20 bg-transparent"
            : "border border-[var(--border)] bg-white",
        className
      )}
    >
      {svg}
    </span>
  );
}
