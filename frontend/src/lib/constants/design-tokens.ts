/**
 * Programmatic design tokens mirroring src/styles/tokens.css for JS/canvas/charts.
 */
export const DESIGN_TOKENS = {
  colors: {
    primary: "#4B4DFF",
    secondary: "#6D3DFF",
    backgroundLight: "#FFFFFF",
    backgroundStudio: "#0B0C12",
    surfaceStudio: "#12141F",
    textPrimary: "#090A0F",
    textMuted: "#666677",
    success: "#16A34A",
    warning: "#D97706",
    danger: "#DC2626",
  },
  radii: {
    control: "12px",
    card: "20px",
    pill: "9999px",
  },
  motion: {
    fast: "150ms cubic-bezier(0.22, 1, 0.36, 1)",
    normal: "300ms cubic-bezier(0.22, 1, 0.36, 1)",
  },
} as const;
