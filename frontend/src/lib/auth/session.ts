import { env } from "@/lib/env";
import type { AuthSession, AuthUser, UserRole } from "@/types";

export const AUTH_COOKIE_NAME = "gencut_session";

export const MOCK_CREATOR_USER: AuthUser = {
  id: "usr_demo_creator",
  email: "creator@genzneuralx.ai",
  fullName: "Alex Rivera",
  role: "admin",
  planTier: "studio",
};

/**
 * Build a baseline unauthenticated or mock-dev session state.
 * Replace with server-side JWT/OAuth verification in Phase 1.
 */
export function getInitialAuthSession(): AuthSession {
  if (env.enableMockAuth) {
    return {
      user: MOCK_CREATOR_USER,
      accessToken: "dev-mock-token",
      isAuthenticated: true,
      isLoading: false,
    };
  }

  return {
    user: null,
    accessToken: null,
    isAuthenticated: false,
    isLoading: false,
  };
}

export function hasRequiredRole(
  user: AuthUser | null,
  allowedRoles: UserRole[]
): boolean {
  if (!user) return false;
  return allowedRoles.includes(user.role);
}
