"use client";

import * as React from "react";
import { Bell, CheckCheck } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";
import {
  INITIAL_NOTIFICATIONS,
  type WorkspaceNotification,
} from "@/lib/data/workspace-data";

type NotifFilter = "all" | "unread" | WorkspaceNotification["category"];

export default function NotificationsPage() {
  const [items, setItems] = React.useState<WorkspaceNotification[]>(
    INITIAL_NOTIFICATIONS
  );
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<NotifFilter>("all");

  const unreadCount = items.filter((n) => n.unread).length;

  const filterFn = React.useCallback(
    (item: WorkspaceNotification) => {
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
    pageSize: 4,
    filterFn,
  });

  function markAllRead() {
    setItems((prev) => prev.map((n) => ({ ...n, unread: false })));
  }

  function toggleRead(id: string) {
    setItems((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: !n.unread } : n))
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Notifications</h1>
          <p className="text-sm text-[var(--muted-foreground)]">
            Render completion alerts, usage notices, and team activity.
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
          Mark all as read ({unreadCount})
        </Button>
      </div>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search notifications..."
        filterValue={filter}
        onFilterChange={(val) => {
          setFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "all", label: "All" },
          { value: "unread", label: "Unread" },
          { value: "render", label: "Renders" },
          { value: "billing", label: "Billing" },
          { value: "team", label: "Team" },
        ]}
      />

      {pagination.totalItems === 0 ? (
        <EmptyState
          icon={Bell}
          title="No notifications to show"
          description="You are all caught up, or no alerts matched your filter."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setFilter("all");
              }}
            >
              Show All Notifications
            </Button>
          }
        />
      ) : (
        <Card>
          <CardContent className="space-y-4 pt-5">
            <div className="divide-y divide-[var(--border)]">
              {pagination.paginatedItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-subtle)] text-[var(--brand-primary)]">
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold">{item.title}</p>
                        {item.unread ? <Badge>Unread</Badge> : null}
                      </div>
                      <p className="text-xs text-[var(--muted-foreground)]">{item.detail}</p>
                      <p className="font-mono text-[10px] text-[var(--muted-foreground)]">
                        {item.time}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => toggleRead(item.id)}
                  >
                    {item.unread ? "Mark read" : "Mark unread"}
                  </Button>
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
