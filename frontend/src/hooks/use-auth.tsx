"use client";

import * as React from "react";
import { AUTH_COOKIE_NAME, getInitialAuthSession } from "@/lib/auth/session";
import { authService } from "@/services/auth.service";
import type { AuthSession, AuthUser } from "@/types";

interface AuthContextValue extends AuthSession {
  signInDemo: (role?: AuthUser["role"], overrides?: Partial<AuthUser>) => void;
  setAuthenticatedSession: (user: AuthUser, accessToken: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);
const TOKEN_STORAGE_KEY = "gencut_access_token";

function setSessionCookie(token: string | null) {
  if (typeof document === "undefined") return;
  const secureFlag =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  if (token) {
    document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; path=/; max-age=3600; SameSite=Lax${secureFlag}`;
    window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    document.cookie = `${AUTH_COOKIE_NAME}=; path=/; max-age=0; SameSite=Lax${secureFlag}`;
    window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = React.useState<AuthSession>(() =>
    getInitialAuthSession()
  );

  React.useEffect(() => {
    if (typeof window === "undefined") return;
    const storedToken = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!storedToken || storedToken === "dev-mock-token") return;

    let active = true;
    void authService
      .me(storedToken)
      .then((user) => {
        if (active) {
          setSession({
            user,
            accessToken: storedToken,
            isAuthenticated: true,
            isLoading: false,
          });
        }
      })
      .catch(() => {
        if (active) {
          setSessionCookie(null);
          setSession({
            user: null,
            accessToken: null,
            isAuthenticated: false,
            isLoading: false,
          });
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const setAuthenticatedSession = React.useCallback(
    (user: AuthUser, accessToken: string) => {
      setSessionCookie(accessToken);
      setSession({
        user,
        accessToken,
        isAuthenticated: true,
        isLoading: false,
      });
    },
    []
  );

  const signInDemo = React.useCallback(
    (role: AuthUser["role"] = "user", overrides?: Partial<AuthUser>) => {
      const token = "dev-mock-token";
      setSessionCookie(token);
      setSession({
        user: {
          id: "usr_demo_creator",
          email: "creator@genzneuralx.ai",
          fullName: "Alex Rivera",
          role,
          planTier: "studio",
          emailVerified: true,
          twoFactorEnabled: false,
          ...overrides,
        },
        accessToken: token,
        isAuthenticated: true,
        isLoading: false,
      });
    },
    []
  );

  const signOut = React.useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // Backend unreachable or mock session; still clear client session
    }
    setSessionCookie(null);
    setSession({
      user: null,
      accessToken: null,
      isAuthenticated: false,
      isLoading: false,
    });
  }, []);

  const value = React.useMemo(
    () => ({
      ...session,
      signInDemo,
      setAuthenticatedSession,
      signOut,
    }),
    [session, signInDemo, setAuthenticatedSession, signOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = React.useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
