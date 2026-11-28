import { RoleGuard } from "@/lib/auth/guards";

export default function AuthenticatedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <RoleGuard
      allowedRoles={[
        "user",
        "super_admin",
        "admin",
        "support",
        "finance_manager",
      ]}
      requiredPermission="projects:read"
    >
      {children}
    </RoleGuard>
  );
}
