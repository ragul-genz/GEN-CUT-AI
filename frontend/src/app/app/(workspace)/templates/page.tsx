"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, LayoutTemplate } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { ROUTES } from "@/lib/constants/routes";
import { EDITING_TEMPLATES, type EditingTemplate } from "@/lib/data/workspace-data";

type CategoryFilter = "All" | EditingTemplate["category"];

export default function TemplatesPage() {
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState<CategoryFilter>("All");

  const filterFn = React.useCallback(
    (tpl: EditingTemplate) => {
      const catOk = category === "All" || tpl.category === category;
      const queryOk =
        !query.trim() ||
        tpl.name.toLowerCase().includes(query.toLowerCase()) ||
        tpl.summary.toLowerCase().includes(query.toLowerCase());
      return catOk && queryOk;
    },
    [query, category]
  );

  const pagination = useFilteredPagination({
    items: EDITING_TEMPLATES,
    pageSize: 4,
    filterFn,
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Templates</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Pre-calibrated pacing curves, LUT profiles, and aspect ratios for fast starts.
        </p>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search templates..."
        filterValue={category}
        onFilterChange={(val) => {
          setCategory(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "All", label: "All" },
          { value: "YouTube", label: "YouTube" },
          { value: "Reels / Shorts", label: "Reels / Shorts" },
          { value: "Commercial", label: "Commercial" },
          { value: "Podcast", label: "Podcast" },
        ]}
      />

      {pagination.totalItems === 0 ? (
        <EmptyState
          icon={LayoutTemplate}
          title="No matching templates"
          description="Try a different keyword or reset the category filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setCategory("All");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            {pagination.paginatedItems.map((tpl) => (
              <Card key={tpl.id} className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <Badge>{tpl.category}</Badge>
                    <span className="font-mono text-xs text-[var(--muted-foreground)]">
                      {tpl.aspectRatio} • {tpl.fps} FPS
                    </span>
                  </div>
                  <CardTitle className="flex items-center gap-2 pt-2">
                    <LayoutTemplate className="h-4 w-4 text-[var(--brand-primary)]" />
                    {tpl.name}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-sm text-[var(--muted-foreground)]">{tpl.summary}</p>
                  <p className="font-mono text-xs text-[var(--brand-primary)]">
                    {tpl.avgCutCadence}
                  </p>
                </CardContent>
                <CardFooter>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href={`${ROUTES.app.newProject}?template=${tpl.id}`}>
                      Use Template
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </CardFooter>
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
