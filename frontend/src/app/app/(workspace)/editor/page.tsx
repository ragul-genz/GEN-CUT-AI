"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Scissors } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { ROUTES } from "@/lib/constants/routes";
import { WORKSPACE_PROJECTS } from "@/lib/data/workspace-data";
import { projectsService, type BackendProject } from "@/services/projects.service";
import type { AspectRatio, ProjectStatus, VideoProject } from "@/types";

type RatioFilter = "all" | AspectRatio;

function toVideoProject(row: BackendProject): VideoProject {
  const validStatus: ProjectStatus =
    row.status === "ready" ||
    row.status === "processing" ||
    row.status === "archived" ||
    row.status === "draft"
      ? row.status
      : "draft";
  const totalDuration = Array.isArray(row.raw_assets)
    ? Math.round(
        row.raw_assets.reduce(
          (sum, item) => sum + Number((item as Record<string, unknown>).duration_seconds ?? 0),
          0
        )
      )
    : 0;
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    aspectRatio: row.aspect_ratio,
    fps: row.fps,
    durationSeconds: totalDuration,
    status: validStatus,
    updatedAt: row.updated_at ?? "",
  };
}

export default function EditorLauncherPage() {
  const { accessToken } = useAuth();
  const [query, setQuery] = React.useState("");
  const [ratioFilter, setRatioFilter] = React.useState<RatioFilter>("all");
  const [remoteProjects, setRemoteProjects] = React.useState<VideoProject[]>([]);

  React.useEffect(() => {
    if (!accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    projectsService
      .list(accessToken)
      .then((rows) => {
        if (active) setRemoteProjects(rows.map(toVideoProject));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [accessToken]);

  const combinedProjects = React.useMemo(() => {
    const seen = new Set<string>();
    const merged: VideoProject[] = [];
    for (const item of [...remoteProjects, ...WORKSPACE_PROJECTS]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    return merged;
  }, [remoteProjects]);

  const filterFn = React.useCallback(
    (project: VideoProject) => {
      const ratioOk = ratioFilter === "all" || project.aspectRatio === ratioFilter;
      const queryOk =
        !query.trim() ||
        project.title.toLowerCase().includes(query.toLowerCase());
      return ratioOk && queryOk;
    },
    [query, ratioFilter]
  );

  const pagination = useFilteredPagination({
    items: combinedProjects,
    pageSize: 4,
    filterFn,
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">AI Editor Studio</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Select a sequence to launch the non-linear studio timeline.
          </p>
        </div>
        <Button asChild>
          <Link href={ROUTES.app.editor("demo-project")}>
            <Scissors className="h-4 w-4" />
            Launch Active Sequence
          </Link>
        </Button>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search sequences..."
        filterValue={ratioFilter}
        onFilterChange={(val) => {
          setRatioFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All Ratios" },
          { value: "16:9", label: "16:9" },
          { value: "9:16", label: "9:16" },
          { value: "1:1", label: "1:1" },
        ]}
      />

      {pagination.totalItems === 0 ? (
        <EmptyState
          icon={Scissors}
          title="No matching sequences"
          description="Clear your filter or launch a fresh sequence in New Project."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setRatioFilter("all");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2">
            {pagination.paginatedItems.map((project) => (
              <Card key={project.id}>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle>{project.title}</CardTitle>
                    <p className="mt-1 font-mono text-xs text-[var(--muted-foreground)]">
                      {project.aspectRatio} • {project.fps} FPS • {project.durationSeconds}s
                    </p>
                  </div>
                  <Badge variant={project.status === "ready" ? "success" : "default"}>
                    {project.status}
                  </Badge>
                </CardHeader>
                <CardContent>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href={ROUTES.app.editor(project.id)}>
                      Open in Studio Timeline
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>

          <PaginationBar
            page={pagination.page}
            totalPages={pagination.totalPages}
            totalItems={pagination.totalItems}
            startItem={pagination.startItem}
            endItem={pagination.endItem}
            onPageChange={pagination.setPage}
          />
        </div>
      )}
    </div>
  );
}
