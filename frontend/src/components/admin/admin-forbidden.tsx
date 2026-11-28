import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants/routes";

export function AdminForbidden({
  role,
  requiredPermission,
}: {
  role?: string;
  requiredPermission?: string;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#090A0F] px-4 text-center text-slate-100">
      <div className="w-full max-w-md space-y-5 rounded-xl border border-[#222638] bg-[#10121A] p-8">
        <div className="flex justify-center">
          <BrandLogo href={ROUTES.marketing.home} surface="dark" size="sm" />
        </div>
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-500/10 text-red-400">
          <ShieldAlert className="h-5 w-5" />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-xs uppercase tracking-widest text-red-400">
            403 • Server Authorization Denied
          </p>
          <h1 className="text-xl font-bold text-white">Restricted Operations Area</h1>
          <p className="text-xs leading-relaxed text-slate-400">
            {role
              ? `Signed in with role "${role}".`
              : "Your account does not hold the required administrative privileges."}{" "}
            {requiredPermission ? `Missing permission: ${requiredPermission}.` : ""}
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
          <Button asChild variant="gradient" size="sm">
            <Link href={ROUTES.app.dashboard}>Open Creator Studio</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="border-slate-700 text-slate-200 hover:bg-white/10"
          >
            <Link href={ROUTES.auth.login}>Switch Account</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
