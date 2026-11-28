import type { UserRole } from "@/types";
import { isAdminRole, roleHasPermission, type Permission } from "@/lib/auth/permissions";

export interface VerifiedTokenClaims {
  sub: string;
  email: string;
  role: UserRole;
  type?: string;
  exp?: number;
}

function decodeBase64Url(segment: string): Uint8Array {
  const padded = segment.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (segment.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const bytes = decodeBase64Url(segment);
  const text = new TextDecoder().decode(bytes);
  return JSON.parse(text) as T;
}

function getJwtSecret(): string {
  return (
    process.env.JWT_SECRET_KEY ||
    process.env.AUTH_SECRET ||
    "replace-with-32-byte-random-secret"
  );
}

/**
 * Cryptographically verify an HS256 JWT using Web Crypto (works in Proxy & Server Components).
 */
export async function verifyHs256Jwt(
  token: string
): Promise<VerifiedTokenClaims | null> {
  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const header = decodeBase64UrlJson<{ alg?: string }>(headerB64);
    if (header.alg !== "HS256") return null;

    const secretBytes = new TextEncoder().encode(getJwtSecret());
    const key = await crypto.subtle.importKey(
      "raw",
      secretBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const signature = decodeBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      signature as unknown as BufferSource,
      data
    );
    if (!valid) return null;

    const claims = decodeBase64UrlJson<VerifiedTokenClaims>(payloadB64);
    if (!claims.sub || (claims.type && claims.type !== "access")) {
      return null;
    }
    if (claims.exp && claims.exp * 1000 < Date.now()) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export interface ServerAuthResult {
  authenticated: boolean;
  authorized: boolean;
  claims: VerifiedTokenClaims | null;
}

/**
 * Enforce server-side authorization for admin routes by verifying the HS256 session JWT
 * AND cross-checking live user/role permissions with the FastAPI backend when reachable.
 */
export async function authorizeAdminOnServer(
  sessionToken: string | undefined,
  requiredPermission: Permission = "admin:read"
): Promise<ServerAuthResult> {
  if (!sessionToken) {
    return { authenticated: false, authorized: false, claims: null };
  }

  const claims = await verifyHs256Jwt(sessionToken);
  if (!claims) {
    return { authenticated: false, authorized: false, claims: null };
  }

  // Server-to-server verification against FastAPI + PostgreSQL when backend is online
  const apiUrl = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1").replace(
    /\/+$/,
    ""
  );
  try {
    const resp = await fetch(`${apiUrl}/admin/overview`, {
      method: "GET",
      headers: { Authorization: `Bearer ${sessionToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (resp.status === 401) {
      return { authenticated: false, authorized: false, claims: null };
    }
    if (resp.status === 403) {
      return { authenticated: true, authorized: false, claims };
    }
    if (resp.ok) {
      const data = (await resp.json()) as { role?: UserRole };
      const liveRole = data.role ?? claims.role;
      const updatedClaims = { ...claims, role: liveRole };
      return {
        authenticated: true,
        authorized: isAdminRole(liveRole) && roleHasPermission(liveRole, requiredPermission),
        claims: updatedClaims,
      };
    }
  } catch {
    // Backend unreachable during offline SSR; fall back to cryptographically verified JWT claims
  }

  const authorized =
    isAdminRole(claims.role) && roleHasPermission(claims.role, requiredPermission);
  return { authenticated: true, authorized, claims };
}
