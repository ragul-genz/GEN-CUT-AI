/**
 * Centralized typed access to public and server environment variables.
 */
export const env = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? "GEN CUT AI",
  companyName: process.env.NEXT_PUBLIC_COMPANY_NAME ?? "GEN Z NEURAL-X",
  tagline: process.env.NEXT_PUBLIC_APP_TAGLINE ?? "Every Frame. Perfectly Crafted.",
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1",
  wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:8000/ws",
  enableAdminPanel: process.env.NEXT_PUBLIC_ENABLE_ADMIN_PANEL !== "false",
  enableMockAuth: process.env.NEXT_PUBLIC_ENABLE_MOCK_AUTH !== "false",
  googleClientId: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "",
} as const;
