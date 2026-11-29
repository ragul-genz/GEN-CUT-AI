"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, Clapperboard, Plus } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { LoadingState } from "@/components/shared/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { ROUTES } from "@/lib/constants/routes";
import { WORKSPACE_PROJECTS } from "@/lib/data/workspace-data";
import { projectsService, type BackendProject } from "@/services/projects.service";
import type { ProjectStatus, VideoProject } from "@/types";

type FilterStatus = "all" | ProjectStatus;

function mapBackendProject(row: BackendProject): VideoProject {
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
    description:
      row.description || `${row.editing_style} • ${row.category} (${row.export_resolution})`,
    aspectRatio: row.aspect_ratio,
    fps: row.fps,
    durationSeconds: totalDuration,
    status: validStatus,
    updatedAt: row.updated_at ? new Date(row.updated_at).toLocaleDateString() : "Just now",
  };
}

export function ProjectListOverview() {
  const { accessToken } = useAuth();
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<FilterStatus>("all");
  const [refreshing, setRefreshing] = React.useState(false);
  const [remoteProjects, setRemoteProjects] = React.useState<VideoProject[]>([]);
  const [refreshTick, setRefreshTick] = React.useState(0);

  React.useEffect(() => {
    if (!accessToken || accessToken === "dev-mock-token") return;
    let active = true;
    projectsService
      .list(accessToken)
      .then((rows) => {
        if (active) {
          setRemoteProjects(rows.map(mapBackendProject));
        }
      })
      .catch(() => {
        // Keep seeded workspace projects available if backend is unreachable
      });
    return () => {
      active = false;
    };
  }, [accessToken, refreshTick]);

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
      const matchesStatus = statusFilter === "all" || project.status === statusFilter;
      const matchesQuery =
        !query.trim() ||
        project.title.toLowerCase().includes(query.toLowerCase()) ||
        (project.description?.toLowerCase().includes(query.toLowerCase()) ?? false);
      return matchesStatus && matchesQuery;
    },
    [query, statusFilter]
  );

  const pagination = useFilteredPagination({
    items: combinedProjects,
    pageSize: 4,
    filterFn,
  });

  function handleRefresh() {
    setRefreshing(true);
    setRefreshTick((prev) => prev + 1);
    setTimeout(() => setRefreshing(false), 350);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My Projects</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Manage sequences, aspect ratios, and FFmpeg export pipelines.
          </p>
        </div>
        <Button asChild>
          <Link href={ROUTES.app.newProject}>
            <Plus className="h-4 w-4" />
            New Project
          </Link>
        </Button>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search projects..."
        filterValue={statusFilter}
        onFilterChange={(val) => {
          setStatusFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All" },
          { value: "ready", label: "Ready" },
          { value: "processing", label: "Processing" },
          { value: "draft", label: "Draft" },
        ]}
        isRefreshing={refreshing}
        onRefresh={handleRefresh}
      />

      {refreshing ? (
        <LoadingState variant="cards" />
      ) : pagination.totalItems === 0 ? (
        <EmptyState
          icon={Clapperboard}
          title="No matching projects"
          description="Try clearing your search filter or create a new project sequence."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setStatusFilter("all");
                pagination.resetPage();
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            {pagination.paginatedItems.map((project) => (
              <Card key={project.id}>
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
                  <Badge
                    variant={
                      project.status === "ready"
                        ? "success"
                        : project.status === "processing"
                          ? "default"
                          : "outline"
                    }
                  >
                    {project.status}
                  </Badge>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
                  <div className="flex items-center gap-3 font-mono text-xs text-[var(--muted-foreground)]">
                    <span>{project.aspectRatio}</span>
                    <span>•</span>
                    <span>{project.fps} fps</span>
                    <span>•</span>
                    <span>{project.durationSeconds}s</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button asChild size="sm" variant="ghost">
                      <Link href={ROUTES.app.projectAnalysis(project.id)}>
                        Analysis
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={ROUTES.app.editor(project.id)}>
                        Open Studio
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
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
