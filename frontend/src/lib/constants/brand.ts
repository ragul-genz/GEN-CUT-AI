import { env } from "@/lib/env";

export const BRAND = {
  name: env.appName,
  company: "GEN Z Neural-X",
  tagline: "Every Frame. Perfectly Crafted.",
  attribution: "A Product by GEN Z Neural-X.",
  supportEmail: "support@genzneuralx.ai",
  copyright: `© ${new Date().getFullYear()} GEN Z Neural-X. All rights reserved.`,
} as const;
