import type { AuthUser, UserRole } from "@/types";

export type Permission =
  | "projects:read"
  | "projects:write"
  | "editor:access"
  | "exports:render"
  | "billing:self"
  | "admin:read"
  | "admin:users:read"
  | "admin:users:write"
  | "admin:roles:manage"
  | "admin:jobs:read"
  | "admin:jobs:write"
  | "admin:finance"
  | "admin:analytics"
  | "admin:support";

export const ADMIN_PORTAL_ROLES: readonly UserRole[] = [
  "super_admin",
  "admin",
  "support",
  "finance_manager",
];

export const ROLE_LABELS: Record<UserRole, string> = {
  user: "User",
  super_admin: "Super Admin",
  admin: "Admin",
  support: "Support",
  finance_manager: "Finance Manager",
};

const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  user: [
    "projects:read",
    "projects:write",
    "editor:access",
    "exports:render",
    "billing:self",
  ],
  support: [
    "projects:read",
    "admin:read",
    "admin:users:read",
    "admin:jobs:read",
    "admin:support",
  ],
  finance_manager: [
    "projects:read",
    "admin:read",
    "admin:finance",
    "admin:analytics",
  ],
  admin: [
    "projects:read",
    "projects:write",
    "editor:access",
    "exports:render",
    "billing:self",
    "admin:read",
    "admin:users:read",
    "admin:users:write",
    "admin:jobs:read",
    "admin:jobs:write",
    "admin:finance",
    "admin:analytics",
    "admin:support",
  ],
  super_admin: [
    "projects:read",
    "projects:write",
    "editor:access",
    "exports:render",
    "billing:self",
    "admin:read",
    "admin:users:read",
    "admin:users:write",
    "admin:roles:manage",
    "admin:jobs:read",
    "admin:jobs:write",
    "admin:finance",
    "admin:analytics",
    "admin:support",
  ],
};

export function roleHasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function hasPermission(user: AuthUser | null, permission: Permission): boolean {
  if (!user) return false;
  return roleHasPermission(user.role, permission);
}

export function isAdminRole(role?: string | null): role is UserRole {
  if (!role) return false;
  return (ADMIN_PORTAL_ROLES as readonly string[]).includes(role);
}
