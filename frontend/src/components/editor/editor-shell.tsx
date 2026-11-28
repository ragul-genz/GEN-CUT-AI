import Link from "next/link";
import { ArrowLeft, Download, SlidersHorizontal } from "lucide-react";
import { BrandLogo } from "@/components/shared/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/lib/constants/routes";

interface EditorShellProps {
  projectId: string;
  children: React.ReactNode;
}

/**
 * Full-bleed dark studio NLE workspace shell for precision video editing.
 */
export function EditorShell({ projectId, children }: EditorShellProps) {
  return (
    <div
      className="flex min-h-screen flex-col"
      style={{
        backgroundColor: "var(--studio-bg)",
        color: "var(--studio-foreground)",
      }}
    >
      <header
        className="flex h-14 items-center justify-between border-b px-4"
        style={{
          backgroundColor: "var(--studio-panel)",
          borderColor: "var(--studio-border)",
        }}
      >
        <div className="flex items-center gap-3.5">
          <Link
            href={ROUTES.app.projects}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Projects
          </Link>
          <div className="h-4 w-px bg-slate-800" />
          <BrandLogo
            href={ROUTES.app.dashboard}
            surface="dark"
            size="sm"
          />
          <Badge className="border border-slate-700 bg-slate-900 font-mono text-slate-300">
            {projectId}
          </Badge>
        </div>

        <div className="flex items-center gap-2.5">
          <Button variant="ghost" size="sm" className="text-slate-300 hover:bg-white/5 hover:text-white">
            <SlidersHorizontal className="h-4 w-4" />
            Sequence Tools
          </Button>
          <Button variant="gradient" size="sm">
            <Download className="h-4 w-4" />
            Export
          </Button>
        </div>
      </header>

      <main className="flex-1 overflow-hidden">{children}</main>
    </div>
  );
}
