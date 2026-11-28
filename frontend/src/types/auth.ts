export type UserRole =
  | "user"
  | "super_admin"
  | "admin"
  | "support"
  | "finance_manager";

export type PlanTier = "starter" | "creator" | "studio" | "enterprise";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  planTier: PlanTier;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
  avatarUrl?: string;
}

export interface AuthSession {
  user: AuthUser | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}
