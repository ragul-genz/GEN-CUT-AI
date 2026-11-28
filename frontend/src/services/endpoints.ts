/**
 * Registry of backend FastAPI endpoints consumed by the frontend service layer.
 */
export const API_ENDPOINTS = {
  health: "/health",
  auth: {
    login: "/auth/login",
    register: "/auth/register",
    logout: "/auth/logout",
    forgotPassword: "/auth/forgot-password",
    resetPassword: "/auth/reset-password",
    verifyEmail: "/auth/verify-email",
    resendVerification: "/auth/resend-verification",
    twoFactorSetup: "/auth/2fa/setup",
    twoFactorVerify: "/auth/2fa/verify",
    twoFactorDisable: "/auth/2fa/disable",
    googleUrl: "/auth/oauth/google/url",
    googleCallback: "/auth/oauth/google/callback",
    me: "/auth/me",
    refresh: "/auth/refresh",
  },
  projects: {
    list: "/projects",
    detail: (id: string) => `/projects/${id}`,
  },
  jobs: {
    list: "/jobs",
    detail: (id: string) => `/jobs/${id}`,
  },
  billing: {
    summary: "/billing/summary",
    checkout: "/billing/checkout",
  },
  admin: {
    metrics: "/admin/metrics",
    users: "/admin/users",
  },
} as const;
