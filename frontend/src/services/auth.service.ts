import { apiClient } from "./api-client";
import { API_ENDPOINTS } from "./endpoints";
import type { AuthUser, PlanTier, UserRole } from "@/types";

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  password: string;
}

interface BackendAuthUser {
  id: string;
  email: string;
  full_name: string;
  role: string;
  plan_tier: string;
  email_verified: boolean;
  two_factor_enabled: boolean;
}

interface BackendAuthResponse {
  user?: BackendAuthUser | null;
  access_token?: string | null;
  token_type?: string;
  requires_two_factor?: boolean;
  challenge_token?: string | null;
  verification_token?: string | null;
}

export interface AuthResponse {
  user?: AuthUser | null;
  access_token?: string | null;
  token_type?: string;
  requires_two_factor?: boolean;
  challenge_token?: string | null;
  verification_token?: string | null;
}

export interface AuthMessageResponse {
  status: string;
  message: string;
  dev_token?: string | null;
}

export interface TwoFactorSetupResponse {
  secret: string;
  otpauth_uri: string;
  recovery_codes: string[];
}

export interface GoogleAuthUrlResponse {
  configured: boolean;
  authorization_url?: string | null;
  state: string;
  message: string;
}

function mapBackendUser(raw?: BackendAuthUser | null): AuthUser | null {
  if (!raw) return null;
  return {
    id: raw.id,
    email: raw.email,
    fullName: raw.full_name,
    role: raw.role as UserRole,
    planTier: raw.plan_tier as PlanTier,
    emailVerified: raw.email_verified,
    twoFactorEnabled: raw.two_factor_enabled,
  };
}

function mapAuthResponse(res: BackendAuthResponse): AuthResponse {
  return {
    ...res,
    user: mapBackendUser(res.user),
  };
}

export const authService = {
  login: async (payload: LoginPayload): Promise<AuthResponse> =>
    mapAuthResponse(
      await apiClient.post<BackendAuthResponse>(API_ENDPOINTS.auth.login, payload)
    ),

  register: async (payload: RegisterPayload): Promise<AuthResponse> =>
    mapAuthResponse(
      await apiClient.post<BackendAuthResponse>(API_ENDPOINTS.auth.register, payload)
    ),

  forgotPassword: (email: string) =>
    apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.forgotPassword, { email }),

  resetPassword: (token: string, new_password: string) =>
    apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.resetPassword, {
      token,
      new_password,
    }),

  verifyEmail: (payload: { email?: string; token?: string; code?: string }) =>
    apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.verifyEmail, payload),

  resendVerification: (email: string) =>
    apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.resendVerification, { email }),

  setupTwoFactor: (token: string) =>
    apiClient.post<TwoFactorSetupResponse>(API_ENDPOINTS.auth.twoFactorSetup, undefined, {
      token,
    }),

  confirmTwoFactor: (code: string, token: string) =>
    apiClient.post<AuthMessageResponse>(
      API_ENDPOINTS.auth.twoFactorConfirm,
      { code },
      { token }
    ),

  verifyTwoFactor: async (
    code: string,
    challenge_token?: string | null
  ): Promise<AuthResponse> =>
    mapAuthResponse(
      await apiClient.post<BackendAuthResponse>(API_ENDPOINTS.auth.twoFactorVerify, {
        code,
        challenge_token,
      })
    ),

  disableTwoFactor: (token: string) =>
    apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.twoFactorDisable, undefined, {
      token,
    }),

  getGoogleAuthUrl: () =>
    apiClient.get<GoogleAuthUrlResponse>(API_ENDPOINTS.auth.googleUrl),

  googleCallback: async (code: string, state: string): Promise<AuthResponse> =>
    mapAuthResponse(
      await apiClient.post<BackendAuthResponse>(API_ENDPOINTS.auth.googleCallback, {
        code,
        state,
      })
    ),

  refresh: async (refreshToken?: string): Promise<AuthResponse> =>
    mapAuthResponse(
      await apiClient.post<BackendAuthResponse>(API_ENDPOINTS.auth.refresh, {
        refresh_token: refreshToken,
      })
    ),

  logout: () => apiClient.post<AuthMessageResponse>(API_ENDPOINTS.auth.logout),

  me: async (token: string): Promise<AuthUser> => {
    const raw = await apiClient.get<BackendAuthUser>(API_ENDPOINTS.auth.me, { token });
    return mapBackendUser(raw)!;
  },
};
