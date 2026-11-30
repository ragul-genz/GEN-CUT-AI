const isDesktopMode = process.env.NEXT_PUBLIC_DESKTOP_MODE === "true";

export const ROUTES = {
  marketing: {
    home: "/",
    features: "/features",
    howItWorks: "/how-it-works",
    pricing: "/pricing",
    about: "/about",
    contact: "/contact",
    faq: "/faq",
    privacy: "/privacy",
    terms: "/terms",
    refundPolicy: "/refund-policy",
    brand: "/brand",
  },
  auth: {
    login: "/login",
    register: "/register",
    forgotPassword: "/forgot-password",
    resetPassword: "/reset-password",
    verifyEmail: "/verify-email",
    twoFactor: "/two-factor",
    googleCallback: "/oauth/google/callback",
  },
  app: {
    dashboard: "/app",
    newProject: "/app/projects/new",
    projects: "/app/projects",
    projectAnalysis: (projectId: string) =>
      isDesktopMode
        ? `/app/projects/analysis?id=${encodeURIComponent(projectId)}`
        : `/app/projects/${projectId}/analysis`,
    aiEditor: "/app/editor",
    editor: (projectId: string) =>
      isDesktopMode
        ? `/app/editor?projectId=${encodeURIComponent(projectId)}`
        : `/app/editor/${projectId}`,
    templates: "/app/templates",
    aiTools: "/app/ai-tools",
    brandKit: "/app/brand-kit",
    assets: "/app/assets",
    exports: "/app/exports",
    billing: "/app/billing",
    usage: "/app/usage",
    team: "/app/team",
    notifications: "/app/notifications",
    support: "/app/support",
    settings: "/app/settings",
  },
  admin: {
    overview: "/admin",
    users: "/admin/users",
    jobs: "/admin/jobs",
    analytics: "/admin/analytics",
  },
} as const;
