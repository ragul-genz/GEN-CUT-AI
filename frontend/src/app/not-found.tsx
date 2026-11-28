import Link from "next/link";
import { BrandMark } from "@/components/shared/brand-mark";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants/routes";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4 text-center">
      <BrandMark surface="light" framed size={48} />
      <h1 className="text-3xl font-bold tracking-tight">404 — Frame Not Found</h1>
      <p className="max-w-md text-sm text-[var(--muted-foreground)]">
        The route you requested does not exist in this GEN CUT AI workspace.
      </p>
      <div className="flex gap-3">
        <Button asChild variant="gradient">
          <Link href={ROUTES.marketing.home}>Return Home</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href={ROUTES.app.dashboard}>Open Dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
