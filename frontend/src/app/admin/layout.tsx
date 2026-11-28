import * as React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminForbidden } from "@/components/admin/admin-forbidden";
import { AdminShell } from "@/components/admin/admin-shell";
import { LoadingState } from "@/components/shared/loading-state";
import { authorizeAdminOnServer } from "@/lib/auth/server-auth";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";

async function AdminServerGate({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const auth = await authorizeAdminOnServer(token, "admin:read");

  if (!auth.authenticated || !auth.claims) {
    redirect("/login?redirect=/admin");
  }

  if (!auth.authorized) {
    return (
      <AdminForbidden
        role={auth.claims.role}
        requiredPermission="admin:read"
      />
    );
  }

  return (
    <AdminShell
      serverRole={auth.claims.role}
      serverEmail={auth.claims.email}
    >
      {children}
    </AdminShell>
  );
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#090A0F] text-slate-200">
          <LoadingState label="Verifying server authorization..." />
        </div>
      }
    >
      <AdminServerGate>{children}</AdminServerGate>
    </React.Suspense>
  );
}
