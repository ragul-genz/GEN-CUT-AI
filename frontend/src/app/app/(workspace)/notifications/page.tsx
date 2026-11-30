"use client";

import * as React from "react";
import { Bell, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import { aiEngineService } from "@/services/ai-engine.service";
import { renderEngineService } from "@/services/render-engine.service";

interface ActivityNotice {
  id: string;
  title: string;
  detail: string;
  category: "render" | "ai";
  timestamp: string;
  unread: boolean;
}

type NotifFilter = "all" | "unread" | "render" | "ai";

export default function NotificationsPage() {
  const { accessToken } = useAuth();
  const isRealSession = Boolean(accessToken && accessToken !== "dev-mock-token");

  const [items, setItems] = React.useState<ActivityNotice[]>([]);
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<NotifFilter>("all");

  React.useEffect(() => {
    if (!isRealSession || !accessToken) return;
    let active = true;
    Promise.all([
      renderEngineService.listHistory(undefined, accessToken).catch(() => []),
      aiEngineService.listJobs(undefined, accessToken).catch(() => []),
    ]).then(([renders, jobs]) => {
      if (!active) return;
      const notices: ActivityNotice[] = [
        ...renders.slice(0, 10).map((r) => ({
          id: `r-${r.id}`,
          title: `Render ${r.status.toUpperCase()} (${r.aspect_ratio} ${r.resolution})`,
          detail: r.error_message || r.stage_message,
          category: "render" as const,
          timestamp: new Date(r.updated_at).toLocaleString(),
          unread: r.status === "failed" || r.status === "completed",
        })),
        ...jobs.slice(0, 10).map((j) => ({
          id: `j-${j.id}`,
          title: `AI Task ${j.job_type.toUpperCase()} — ${j.status}`,
          detail: j.error_message || j.stage_message,
          category: "ai" as const,
          timestamp: new Date(j.updated_at).toLocaleString(),
          unread: false,
        })),
      ];
      setItems(notices);
    });
    return () => {
      active = false;
    };
  }, [isRealSession, accessToken]);

  const unreadCount = items.filter((n) => n.unread).length;

  const filterFn = React.useCallback(
    (item: ActivityNotice) => {
      const filterOk =
        filter === "all"
          ? true
          : filter === "unread"
            ? item.unread
            : item.category === filter;
      const queryOk =
        !query.trim() ||
        item.title.toLowerCase().includes(query.toLowerCase()) ||
        item.detail.toLowerCase().includes(query.toLowerCase());
      return filterOk && queryOk;
    },
    [query, filter]
  );

  const pagination = useFilteredPagination({
    items,
    pageSize: 6,
    filterFn,
  });

  function markAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Notifications</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Live render completion alerts and AI pipeline execution events.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={markAllRead}
          disabled={unreadCount === 0}
        >
          <CheckCheck className="h-4 w-4" />
          Mark all read ({unreadCount})
        </Button>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search events..."
        filterValue={filter}
        onFilterChange={(val) => {
          setFilter(val as NotifFilter);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All Events" },
          { value: "unread", label: "Unread" },
          { value: "render", label: "Renders" },
          { value: "ai", label: "AI Tasks" },
        ]}
      />

      {pagination.totalItems === 0 ? (
        <EmptyState
          icon={Bell}
          title="No workspace activity alerts"
          description={
            isRealSession
              ? "Run a video analysis, transcription, or render export to see live job events here."
              : "Sign in to view live job notifications."
          }
        />
      ) : (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div className="divide-y divide-[var(--border)]">
              {pagination.paginatedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Badge variant="outline" className="uppercase">
                        {item.category}
                      </Badge>
                      <p className="text-sm font-medium">{item.title}</p>
                    </div>
                    <p className="text-xs text-[var(--muted-foreground)]">{item.detail}</p>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--muted-foreground)]">
                    {item.timestamp}
                  </span>
                </div>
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
          </CardContent>
        </Card>
      )}
    </div>
  );
}
