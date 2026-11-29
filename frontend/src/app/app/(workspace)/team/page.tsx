"use client";

import * as React from "react";
import { UserPlus, Users } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { ListToolbar, PaginationBar } from "@/components/shared/list-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useFilteredPagination } from "@/hooks/use-filtered-pagination";

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: "Owner" | "Editor" | "Reviewer";
  status: "Active" | "Invited";
}

type RoleFilter = "All" | TeamMember["role"];

const INITIAL_MEMBERS: TeamMember[] = [
  { id: "m1", name: "Alex Rivera", email: "creator@genzneuralx.ai", role: "Owner", status: "Active" },
  { id: "m2", name: "Maya Lin", email: "maya@genzneuralx.ai", role: "Editor", status: "Active" },
  { id: "m3", name: "Daniel Park", email: "daniel@genzneuralx.ai", role: "Editor", status: "Active" },
  { id: "m4", name: "Priya Nair", email: "priya@genzneuralx.ai", role: "Reviewer", status: "Active" },
  { id: "m5", name: "Samira Khan", email: "samira@agency.io", role: "Reviewer", status: "Invited" },
];

export default function TeamWorkspacePage() {
  const [members, setMembers] = React.useState<TeamMember[]>(INITIAL_MEMBERS);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<TeamMember["role"]>("Editor");
  const [query, setQuery] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<RoleFilter>("All");

  const filterFn = React.useCallback(
    (member: TeamMember) => {
      const roleOk = roleFilter === "All" || member.role === roleFilter;
      const queryOk =
        !query.trim() ||
        member.name.toLowerCase().includes(query.toLowerCase()) ||
        member.email.toLowerCase().includes(query.toLowerCase());
      return roleOk && queryOk;
    },
    [query, roleFilter]
  );

  const pagination = useFilteredPagination({
    items: members,
    pageSize: 4,
    filterFn,
  });

  function handleInvite(event: React.FormEvent) {
    event.preventDefault();
    if (!inviteEmail.trim()) return;
    setMembers((prev) => [
      {
        id: `m_${Date.now()}`,
        name: inviteEmail.split("@")[0],
        email: inviteEmail.trim(),
        role: inviteRole,
        status: "Invited",
      },
      ...prev,
    ]);
    setInviteEmail("");
    pagination.resetPage();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Team Workspace</h1>
        <p className="text-sm text-[var(--muted-foreground)]">
          Collaborate on shared project bins, timelines, and brand kits.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserPlus className="h-4 w-4 text-[var(--brand-primary)]" />
            Invite Collaborator
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleInvite} className="flex flex-wrap gap-3">
            <Input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="editor@agency.com"
              className="max-w-sm"
              required
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as TeamMember["role"])}
              className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
              aria-label="Collaborator Role"
            >
              <option value="Editor">Editor</option>
              <option value="Reviewer">Reviewer</option>
              <option value="Owner">Owner</option>
            </select>
            <Button type="submit">Send Invite</Button>
          </form>
        </CardContent>
      </Card>

      <ListToolbar
        search={query}
        onSearchChange={(val) => {
          setQuery(val);
          pagination.resetPage();
        }}
        searchPlaceholder="Search members by name or email..."
        filterValue={roleFilter}
        onFilterChange={(val) => {
          setRoleFilter(val);
          pagination.resetPage();
        }}
        filterOptions={[
          { value: "All", label: "All Roles" },
          { value: "Owner", label: "Owner" },
          { value: "Editor", label: "Editor" },
          { value: "Reviewer", label: "Reviewer" },
        ]}
      />

      {pagination.totalItems === 0 ? (
        <EmptyState
          icon={Users}
          title="No matching team members"
          description="Clear the search filter or invite a new collaborator above."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQuery("");
                setRoleFilter("All");
              }}
            >
              Reset Filters
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="h-4 w-4 text-[var(--brand-primary)]" />
              Members ({pagination.totalItems})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y divide-[var(--border)]">
              {pagination.paginatedItems.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                >
                  <div>
                    <p className="text-sm font-semibold">{member.name}</p>
                    <p className="font-mono text-xs text-[var(--muted-foreground)]">
                      {member.email}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{member.role}</Badge>
                    <Badge variant={member.status === "Active" ? "success" : "default"}>
                      {member.status}
                    </Badge>
                  </div>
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
