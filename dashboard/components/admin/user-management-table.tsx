"use client";

import { useState } from "react";
import type { AdminPlan, AdminUser, PaginationMetadata } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmationModal } from "@/components/ui/confirmation-modal";
import { toast } from "sonner";
import { useAdminPrivacy } from "@/lib/admin-privacy-context";
import { useAuth } from "@/lib/auth-context";
import {
  Search,
  Sliders,
  Shield,
  ShieldOff,
  Key,
  Globe,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Check,
  Users,
  MoreHorizontal,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface UserManagementTableProps {
  users: AdminUser[] | undefined;
  pagination?: PaginationMetadata;
  isLoading: boolean;
  isFetching?: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  roleFilter: "all" | "admin" | "user";
  onRoleFilterChange: (role: "all" | "admin" | "user") => void;
  planFilter: string;
  onPlanFilterChange: (planId: string) => void;
  availablePlans?: AdminPlan[];
  sortBy: "createdAt" | "email";
  sortOrder: "asc" | "desc";
  onSortChange: (sortBy: "createdAt" | "email", sortOrder: "asc" | "desc") => void;
  page: number;
  onPageChange: (page: number) => void;
  pageSize: number;
  onPageSizeChange: (size: number) => void;
  onSelectUserForPlan: (user: AdminUser) => void;
  onToggleUserRole: (userId: string, newRole: "user" | "admin") => void;
  isRolePending?: boolean;
  onClearFilters: () => void;
}

function renderPlanBadge(planName?: string) {
  const normalized = (planName ?? "Free").toLowerCase();

  if (
    normalized.includes("developer") ||
    normalized.includes("preview") ||
    normalized.includes("pro")
  ) {
    return (
      <span className="inline-flex items-center rounded-full border border-indigo-500/25 bg-indigo-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider whitespace-nowrap text-indigo-400 uppercase">
        {planName}
      </span>
    );
  }

  if (normalized.includes("enterprise") || normalized.includes("custom")) {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/25 bg-amber-500/10 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider whitespace-nowrap text-amber-400 uppercase">
        {planName}
      </span>
    );
  }

  return (
    <span className="border-border/60 bg-secondary/80 text-secondary-foreground inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium tracking-wider whitespace-nowrap uppercase">
      {planName ?? "Free"}
    </span>
  );
}

export function UserManagementTable({
  users,
  pagination,
  isLoading,
  isFetching = false,
  search,
  onSearchChange,
  roleFilter,
  onRoleFilterChange,
  planFilter,
  onPlanFilterChange,
  availablePlans,
  sortBy,
  sortOrder,
  onSortChange,
  page,
  onPageChange,
  pageSize,
  onPageSizeChange,
  onSelectUserForPlan,
  onToggleUserRole,
  isRolePending = false,
  onClearFilters,
}: UserManagementTableProps) {
  const { maskEmail, maskName } = useAdminPrivacy();
  const { user: currentUser } = useAuth();
  const [roleChangeTarget, setRoleChangeTarget] = useState<{
    user: AdminUser;
    targetRole: "user" | "admin";
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const total = pagination?.total ?? users?.length ?? 0;
  const totalPages = Math.max(1, pagination?.totalPages ?? 1);
  const currentPage = Math.min(page, totalPages);

  const handleCopy = (text: string, label: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    toast.success(`Copied ${label} to clipboard`);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleConfirmRoleChange = () => {
    if (roleChangeTarget) {
      onToggleUserRole(roleChangeTarget.user.id, roleChangeTarget.targetRole);
      setRoleChangeTarget(null);
    }
  };

  const hasActiveFilters = Boolean(
    search ||
    roleFilter !== "all" ||
    planFilter !== "all" ||
    sortBy !== "createdAt" ||
    sortOrder !== "desc",
  );

  return (
    <>
      <Card className="gap-0 rounded-xl p-0 font-sans">
        {/* Header Section */}
        <div className="border-border/60 bg-muted/20 flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-foreground text-sm font-semibold tracking-tight">
              User Account Directory
            </h2>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Manage subscription plans, administrative roles, and inspect registered subdomains.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="bg-secondary/80 border-border/60 text-muted-foreground inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium">
              <Users className="text-muted-foreground/70 h-3.5 w-3.5" />
              {total.toLocaleString()} {total === 1 ? "user" : "users"}
            </span>
          </div>
        </div>

        {/* Dedicated Toolbar Row for Search & Filters (Never wraps awkwardly) */}
        <div className="border-border/60 bg-muted/10 flex flex-col gap-2.5 border-b px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Search Bar */}
          <div className="relative w-full lg:w-72">
            <Search className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5" />
            <Input
              type="text"
              placeholder="Search email or name..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="bg-background/90 border-border/70 placeholder:text-muted-foreground/60 h-8.5 pr-8 pl-8 text-xs font-normal"
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                className="text-muted-foreground hover:text-foreground absolute top-2.5 right-2.5 transition-colors"
                title="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Filters Group */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Role Filter */}
            <Select
              value={roleFilter}
              onValueChange={(value) =>
                value && onRoleFilterChange(value as "all" | "admin" | "user")
              }
            >
              <SelectTrigger
                aria-label="Filter by role"
                className="border-border/70 bg-background h-8 min-w-32 rounded-md text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="admin">Admins</SelectItem>
                <SelectItem value="user">Standard users</SelectItem>
              </SelectContent>
            </Select>

            {/* Plan Filter */}
            <Select
              value={planFilter}
              onValueChange={(value) => value && onPlanFilterChange(value)}
            >
              <SelectTrigger
                aria-label="Filter by plan"
                className="border-border/70 bg-background h-8 min-w-32 rounded-md text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All plans</SelectItem>
                {availablePlans?.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name.charAt(0).toUpperCase() + p.name.slice(1)} plan
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Sort */}
            <Select
              value={`${sortBy}:${sortOrder}`}
              onValueChange={(value) => {
                if (!value) return;
                const [nextField, nextDir] = value.split(":") as [
                  "createdAt" | "email",
                  "asc" | "desc",
                ];
                onSortChange(nextField, nextDir);
              }}
            >
              <SelectTrigger
                aria-label="Sort users"
                className="border-border/70 bg-background h-8 min-w-36 rounded-md text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="createdAt:desc">Newest first</SelectItem>
                <SelectItem value="createdAt:asc">Oldest first</SelectItem>
                <SelectItem value="email:asc">Email A–Z</SelectItem>
                <SelectItem value="email:desc">Email Z–A</SelectItem>
              </SelectContent>
            </Select>

            {/* Page Size */}
            <Select
              value={String(pageSize)}
              onValueChange={(value) => value && onPageSizeChange(Number(value))}
            >
              <SelectTrigger
                aria-label="Users per page"
                className="border-border/70 bg-background h-8 min-w-28 rounded-md text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 15, 25, 50].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size} / page
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {hasActiveFilters && (
              <Button
                size="sm"
                variant="ghost"
                onClick={onClearFilters}
                className="text-muted-foreground hover:text-foreground h-8.5 px-2.5 text-xs font-normal"
              >
                Reset
              </Button>
            )}
          </div>
        </div>

        {/* Users Table */}
        <div className="w-full min-w-0">
          <Table className="w-full min-w-[990px] table-fixed text-left text-xs">
            <colgroup>
              <col className="w-[190px]" />
              <col className="w-[100px]" />
              <col className="w-[120px]" />
              <col className="w-[85px]" />
              <col className="w-[300px]" />
              <col className="w-[130px]" />
              <col className="w-[64px]" />
            </colgroup>
            <TableHeader className="bg-muted/30 text-muted-foreground text-[11px] font-semibold tracking-wider uppercase">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4 py-3">User Account</TableHead>
                <TableHead className="px-4 py-3">Role</TableHead>
                <TableHead className="px-4 py-3">Assigned Plan</TableHead>
                <TableHead className="px-4 py-3">SSH Keys</TableHead>
                <TableHead className="px-4 py-3">Domains</TableHead>
                <TableHead className="px-4 py-3">Joined Date</TableHead>
                <TableHead className="px-4 py-3 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="divide-border/30 divide-y">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <TableRow key={`user-skel-${i}`} className="animate-pulse hover:bg-transparent">
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-4 w-36 rounded" />
                      <div className="bg-muted/60 mt-1 h-3 w-20 rounded" />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-5 w-16 rounded-full" />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-5 w-20 rounded-full" />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-4 w-12 rounded" />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-5 w-32 rounded" />
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      <div className="bg-muted h-4 w-20 rounded" />
                    </TableCell>
                    <TableCell className="px-4 py-3 text-right">
                      <div className="bg-muted ml-auto h-7 w-28 rounded" />
                    </TableCell>
                  </TableRow>
                ))
              ) : users?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-14 text-center">
                    <div className="text-muted-foreground flex flex-col items-center justify-center gap-1.5">
                      <Users className="text-muted-foreground/40 mb-1 h-7 w-7" />
                      <span className="text-foreground text-xs font-semibold">
                        No users matching criteria
                      </span>
                      <p className="text-muted-foreground text-xs">
                        {hasActiveFilters
                          ? "Try adjusting or clearing your search filters."
                          : "User accounts will appear here once registered."}
                      </p>
                      {hasActiveFilters && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={onClearFilters}
                          className="mt-2 text-xs"
                        >
                          Clear Filters
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                users?.map((u) => (
                  <TableRow key={u.id} className="group transition-colors">
                    {/* User Account */}
                    <TableCell className="px-4 py-3">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="text-foreground min-w-0 truncate font-medium"
                          title={maskEmail(u.email)}
                        >
                          {maskEmail(u.email)}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(u.email, "email", `user-${u.id}`)}
                          className="text-muted-foreground/50 hover:text-foreground opacity-0 transition-opacity group-hover:opacity-100"
                          title="Copy email"
                        >
                          {copiedKey === `user-${u.id}` ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                      {u.name && (
                        <p
                          className="text-muted-foreground mt-0.5 truncate text-[11px] font-normal"
                          title={maskName(u.name)}
                        >
                          {maskName(u.name)}
                        </p>
                      )}
                    </TableCell>

                    {/* Role */}
                    <TableCell className="px-4 py-3">
                      {u.role === "admin" ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/25 bg-purple-500/10 px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-purple-400">
                          <Shield className="h-3 w-3" /> Admin
                        </span>
                      ) : (
                        <span className="border-border/50 bg-secondary/60 text-muted-foreground inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-medium whitespace-nowrap">
                          User
                        </span>
                      )}
                    </TableCell>

                    {/* Plan */}
                    <TableCell className="px-4 py-3">{renderPlanBadge(u.planName)}</TableCell>

                    {/* SSH Keys */}
                    <TableCell className="text-muted-foreground px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-normal">
                        <Key className="text-muted-foreground/60 h-3.5 w-3.5" />
                        <span>{u.sshKeyCount}</span>
                      </span>
                    </TableCell>

                    {/* Domains */}
                    <TableCell className="px-4 py-3">
                      {(() => {
                        const domains = [
                          ...(u.reservedSubdomains ?? []).map((domain) => ({
                            domain,
                            kind: "subdomain" as const,
                          })),
                          ...(u.customDomains ?? []).map((customDomain) => ({
                            domain: customDomain.domain,
                            kind: "custom" as const,
                            status: customDomain.status,
                          })),
                        ];

                        return domains.length > 0 ? (
                          <div className="flex max-w-full min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden">
                            {domains.slice(0, 2).map((entry) => (
                              <span
                                key={`${entry.kind}-${entry.domain}`}
                                title={
                                  entry.kind === "custom"
                                    ? `${entry.domain} (${entry.status})`
                                    : entry.domain
                                }
                                className={`inline-flex max-w-[45%] min-w-0 shrink items-center gap-1 overflow-hidden rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${
                                  entry.kind === "subdomain"
                                    ? "border-border/60 bg-secondary/60 text-foreground"
                                    : entry.status === "verified"
                                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                                      : entry.status === "failed"
                                        ? "border-destructive/25 bg-destructive/10 text-destructive"
                                        : "border-amber-500/25 bg-amber-500/10 text-amber-400"
                                }`}
                              >
                                <Globe className="h-2.5 w-2.5 shrink-0" />
                                <span className="truncate">{entry.domain}</span>
                              </span>
                            ))}
                            {domains.length > 2 && (
                              <span
                                className="border-border/60 bg-muted text-muted-foreground shrink-0 rounded border px-1.5 py-0.5 text-[10px]"
                                title={domains
                                  .slice(2)
                                  .map((entry) => entry.domain)
                                  .join(", ")}
                              >
                                +{domains.length - 2} more
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground/40 text-xs">—</span>
                        );
                      })()}
                    </TableCell>

                    {/* Joined Date */}
                    <TableCell className="text-muted-foreground px-4 py-3 text-xs font-normal">
                      {new Date(u.createdAt).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="px-4 py-3 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="h-8 w-8"
                              aria-label={`Actions for ${maskEmail(u.email)}`}
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          }
                        />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => onSelectUserForPlan(u)}>
                            <Sliders /> Assign plan
                          </DropdownMenuItem>
                          {u.id !== currentUser?.id && (
                            <DropdownMenuItem
                              disabled={isRolePending}
                              variant={u.role === "admin" ? "destructive" : "default"}
                              onClick={() =>
                                setRoleChangeTarget({
                                  user: u,
                                  targetRole: u.role === "admin" ? "user" : "admin",
                                })
                              }
                            >
                              {u.role === "admin" ? <ShieldOff /> : <Shield />}
                              {u.role === "admin" ? "Demote" : "Make admin"}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Server-Side Pagination Bar */}
        <div className="border-border/60 bg-muted/10 text-muted-foreground flex flex-col gap-3 border-t px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
          <div>
            {total > 0 ? (
              <>
                Showing{" "}
                <span className="text-foreground font-semibold">
                  {(currentPage - 1) * pageSize + 1}
                </span>{" "}
                to{" "}
                <span className="text-foreground font-semibold">
                  {Math.min(currentPage * pageSize, total)}
                </span>{" "}
                of <span className="text-foreground font-semibold">{total.toLocaleString()}</span>{" "}
                accounts
                {isFetching && (
                  <span className="text-primary ml-2.5 inline-flex items-center gap-1 text-[11px]">
                    <RefreshCw className="h-3 w-3 animate-spin" /> Updating...
                  </span>
                )}
              </>
            ) : (
              <span>0 accounts found</span>
            )}
          </div>

          <div className="flex items-center gap-1.5 self-end sm:self-auto">
            {/* First Page */}
            <Button
              size="icon"
              variant="outline"
              onClick={() => onPageChange(1)}
              disabled={currentPage <= 1 || isLoading}
              className="border-border/60 h-8 w-8"
              title="First Page"
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </Button>

            {/* Prev Page */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1 || isLoading}
              className="border-border/60 h-8 px-2.5 text-xs font-medium"
            >
              <ChevronLeft className="mr-0.5 h-3.5 w-3.5" /> Prev
            </Button>

            <span className="text-muted-foreground px-2 text-xs font-medium">
              Page <span className="text-foreground font-semibold">{currentPage}</span> of{" "}
              <span className="text-foreground font-semibold">{totalPages}</span>
            </span>

            {/* Next Page */}
            <Button
              size="sm"
              variant="outline"
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages || isLoading}
              className="border-border/60 h-8 px-2.5 text-xs font-medium"
            >
              Next <ChevronRight className="ml-0.5 h-3.5 w-3.5" />
            </Button>

            {/* Last Page */}
            <Button
              size="icon"
              variant="outline"
              onClick={() => onPageChange(totalPages)}
              disabled={currentPage >= totalPages || isLoading}
              className="border-border/60 h-8 w-8"
              title="Last Page"
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>

      {/* Confirmation Modal before Role Update */}
      <ConfirmationModal
        isOpen={Boolean(roleChangeTarget)}
        onClose={() => setRoleChangeTarget(null)}
        onConfirm={handleConfirmRoleChange}
        title={
          roleChangeTarget?.targetRole === "admin"
            ? "Promote Account to Admin"
            : "Demote Admin Account"
        }
        description={`Are you sure you want to change the role of '${roleChangeTarget ? maskEmail(roleChangeTarget.user.email) : ""}' to ${roleChangeTarget?.targetRole.toUpperCase()}?`}
        confirmText={
          roleChangeTarget?.targetRole === "admin" ? "Promote to Admin" : "Demote to User"
        }
        variant={roleChangeTarget?.targetRole === "admin" ? "default" : "destructive"}
        isPending={isRolePending}
      />
    </>
  );
}
