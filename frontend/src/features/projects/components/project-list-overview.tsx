import Link from "next/link";
import { ArrowUpRight, Clapperboard, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ROUTES } from "@/lib/constants/routes";
import type { VideoProject } from "@/types";

const SAMPLE_PROJECTS: VideoProject[] = [
  {
    id: "demo-project",
    ownerId: "usr_demo_creator",
    title: "Product Launch Reel — Q4",
    description: "16:9 hero trailer & vertical social cutdowns",
    aspectRatio: "16:9",
    fps: 60,
    durationSeconds: 74,
    status: "ready",
    updatedAt: "Just now",
  },
  {
    id: "neural-keynote-cut",
    ownerId: "usr_demo_creator",
    title: "GEN Z NEURAL-X Keynote Teaser",
    description: "Multi-cam speaker cut with chapter markers",
    aspectRatio: "9:16",
    fps: 30,
    durationSeconds: 45,
    status: "draft",
    updatedAt: "2 hours ago",
  },
];

export function ProjectListOverview() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Video Projects</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage sequences, aspect ratios, and FFmpeg export pipelines.
          </p>
        </div>
        <Button asChild variant="gradient">
          <Link href={ROUTES.app.editor("new-sequence")}>
            <Plus className="h-4 w-4" />
            New Project
          </Link>
        </Button>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        {SAMPLE_PROJECTS.map((project) => (
          <Card key={project.id} className="transition-all hover:-translate-y-0.5">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Clapperboard className="h-4 w-4 text-[var(--brand-primary)]" />
                  {project.title}
                </CardTitle>
                <p className="text-xs text-[var(--muted-foreground)]">
                  {project.description}
                </p>
              </div>
              <Badge variant={project.status === "ready" ? "success" : "default"}>
                {project.status}
              </Badge>
            </CardHeader>
            <CardContent className="flex items-center justify-between border-t border-[var(--border)] pt-4">
              <div className="flex items-center gap-3 font-mono text-xs text-[var(--muted-foreground)]">
                <span>{project.aspectRatio}</span>
                <span>•</span>
                <span>{project.fps} fps</span>
                <span>•</span>
                <span>{project.durationSeconds}s</span>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href={ROUTES.app.editor(project.id)}>
                  Open Studio
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
