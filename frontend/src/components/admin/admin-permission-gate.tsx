import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminForbidden } from "@/components/admin/admin-forbidden";
import { authorizeAdminOnServer } from "@/lib/auth/server-auth";
import type { Permission } from "@/lib/auth/permissions";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";
import type { UserRole } from "@/types";

interface AdminPermissionGateProps {
  requiredPermission: Permission;
  children: (claims: { role: UserRole; email: string }) => React.ReactNode;
}

/**
 * Reusable server-side RBAC gate for individual admin sections.
 */
export async function AdminPermissionGate({
  requiredPermission,
  children,
}: AdminPermissionGateProps) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const auth = await authorizeAdminOnServer(token, requiredPermission);

  if (!auth.authenticated || !auth.claims) {
    redirect("/login?redirect=/admin");
  }

  if (!auth.authorized) {
    return (
      <AdminForbidden
        role={auth.claims.role}
        requiredPermission={requiredPermission}
      />
    );
  }

  return <>{children({ role: auth.claims.role, email: auth.claims.email })}</>;
}
