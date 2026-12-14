import {
  getListStaffAccountsQueryKey,
  problemNotice,
  useListStaffAccounts,
  useReactivateStaffAccount,
  type StaffAccount,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Tabs, TabsList, TabsTrigger } from "@solid-tech/ui/components/tabs";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { PlusIcon, UsersIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { SettingsHeader } from "@/components/settings-header";
import { ResetPasswordSheet } from "@/features/staff/reset-password-sheet";
import { StaffSheet } from "@/features/staff/staff-sheet";
import { getStaffInitials } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

export type StaffTab = "active" | "deactivated";

export function StaffPage({ tab }: { tab: StaffTab }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: "/staff" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);
  const [resetTarget, setResetTarget] = useState<StaffAccount | null>(null);

  const staffQuery = useListStaffAccounts();
  const reactivateMutation = useReactivateStaffAccount({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const accounts = staffQuery.data ?? [];

  const { activeAccounts, deactivatedAccounts, activeAdminCount } = useMemo(() => {
    const active = accounts.filter((account) => account.isActive);
    const deactivated = accounts.filter((account) => !account.isActive);
    const admins = active.filter((account) => account.role === "admin").length;
    return {
      activeAccounts: active,
      deactivatedAccounts: deactivated,
      activeAdminCount: admins,
    };
  }, [accounts]);

  const rows = tab === "active" ? activeAccounts : deactivatedAccounts;
  const hasData = staffQuery.isSuccess;
  const subtitle = hasData
    ? `${activeAccounts.length} active · ${activeAdminCount} ${activeAdminCount === 1 ? "admin" : "admins"}`
    : "Manage staff accounts, roles and password resets.";

  const openAddSheet = () => {
    setEditingStaff(null);
    setSheetOpen(true);
  };

  const openEditSheet = (account: StaffAccount) => {
    setEditingStaff(account);
    setSheetOpen(true);
  };

  const handleTabChange = (next: string) => {
    void navigate({
      search: (prev) => ({ ...prev, tab: next === "deactivated" ? "deactivated" : "active" }),
      replace: true,
    });
  };

  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <SettingsHeader
        subtitle={subtitle}
        staffCount={hasData ? activeAccounts.length : undefined}
        actions={
          <Button onClick={openAddSheet}>
            <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Add staff
          </Button>
        }
      />

      {staffQuery.isError ? (
        <StaffError error={staffQuery.error} onRetry={() => void staffQuery.refetch()} />
      ) : (
        <Card className="overflow-hidden">
          <div className="px-5 pt-2">
            <Tabs value={tab} onValueChange={handleTabChange}>
              <TabsList>
                <TabsTrigger value="active">
                  Active{" "}
                  <span className="ml-1 font-medium text-ink-muted tabular-nums">
                    {activeAccounts.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="deactivated">
                  Deactivated{" "}
                  <span className="ml-1 font-medium text-ink-muted tabular-nums">
                    {deactivatedAccounts.length}
                  </span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {staffQuery.isPending ? (
            <div className="px-5 py-8 type-body-sm text-ink-muted">Loading staff…</div>
          ) : rows.length === 0 ? (
            <EmptyStaff tab={tab} onAdd={openAddSheet} />
          ) : (
            <>
              {/* Stacked rows on phones (DESIGN.md "Admin > Tables": below 768px) */}
              <ul className="divide-y divide-line md:hidden">
                {rows.map((account) => {
                  const reactivating =
                    reactivateMutation.isPending && reactivateMutation.variables?.id === account.id;
                  return (
                    <li
                      key={account.id}
                      className={cn(
                        "flex flex-col gap-3 px-5 py-4",
                        !account.isActive && "text-ink-muted",
                      )}
                    >
                      <div className="flex items-center gap-3">
                        <StaffAvatar fullName={account.fullName} active={account.isActive} />
                        <div className="min-w-0 flex-1">
                          <span className="block truncate type-label">{account.fullName}</span>
                          <span className="block truncate type-caption text-ink-muted">
                            @{account.username}
                          </span>
                        </div>
                        <StaffRoleBadge role={account.role} />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <StaffStatusBadge account={account} />
                        <StaffRowActions
                          account={account}
                          reactivating={reactivating}
                          onResetPassword={setResetTarget}
                          onEdit={openEditSheet}
                          onReactivate={(id) => reactivateMutation.mutate({ id })}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>

              {/* Data table from 768px up */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Staff member</TableHead>
                      <TableHead>Role</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((account) => {
                      const reactivating =
                        reactivateMutation.isPending &&
                        reactivateMutation.variables?.id === account.id;
                      return (
                        <TableRow
                          key={account.id}
                          className={!account.isActive ? "text-ink-muted" : undefined}
                        >
                          <TableCell className="py-2">
                            <div className="flex items-center gap-3">
                              <StaffAvatar fullName={account.fullName} active={account.isActive} />
                              <div className="min-w-0">
                                <span className="block truncate type-label">
                                  {account.fullName}
                                </span>
                                <span className="block truncate type-caption text-ink-muted">
                                  @{account.username}
                                </span>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="py-2">
                            <StaffRoleBadge role={account.role} />
                          </TableCell>
                          <TableCell className="py-2">
                            <StaffStatusBadge account={account} />
                          </TableCell>
                          <TableCell className="py-2 text-right">
                            <StaffRowActions
                              account={account}
                              reactivating={reactivating}
                              onResetPassword={setResetTarget}
                              onEdit={openEditSheet}
                              onReactivate={(id) => reactivateMutation.mutate({ id })}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </>
          )}

          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              Staff are deactivated, never deleted, so their sales history stays.
            </p>
          </CardFooter>
        </Card>
      )}

      <StaffSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingStaff={editingStaff}
        activeAdminCount={activeAdminCount}
      />

      <ResetPasswordSheet
        staff={resetTarget}
        onOpenChange={(open) => {
          if (!open) setResetTarget(null);
        }}
      />
    </div>
  );
}

// DESIGN.md "Screen patterns > Avatar": 36px initials, md radius, shelf ground, primary label;
// deactivated surface-sunken + ink-muted.
function StaffAvatar({ fullName, active }: { fullName: string; active: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-md type-label",
        active ? "bg-shelf text-primary" : "bg-surface-sunken text-ink-muted",
      )}
    >
      {getStaffInitials(fullName)}
    </span>
  );
}

function StaffRoleBadge({ role }: { role: StaffAccount["role"] }) {
  return (
    <Badge tone={role === "admin" ? "brand" : "neutral"} plain>
      {role === "admin" ? "Admin" : "Employee"}
    </Badge>
  );
}

function StaffStatusBadge({ account }: { account: StaffAccount }) {
  if (!account.isActive) {
    return <Badge tone="neutral">Deactivated</Badge>;
  }
  if (account.mustChangePassword) {
    return <Badge tone="warning">Password reset</Badge>;
  }
  return <Badge tone="success">Active</Badge>;
}

function StaffRowActions({
  account,
  reactivating,
  onResetPassword,
  onEdit,
  onReactivate,
}: {
  account: StaffAccount;
  reactivating: boolean;
  onResetPassword: (account: StaffAccount) => void;
  onEdit: (account: StaffAccount) => void;
  onReactivate: (id: number) => void;
}) {
  if (!account.isActive) {
    return (
      <div className="inline-flex items-center justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={reactivating}
          aria-label={`Reactivate ${account.fullName}`}
          onClick={() => onReactivate(account.id)}
        >
          {reactivating ? "Reactivating…" : "Reactivate"}
        </Button>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center justify-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Reset password for ${account.fullName}`}
        onClick={() => onResetPassword(account)}
      >
        Reset password
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={`Edit ${account.fullName}`}
        onClick={() => onEdit(account)}
      >
        Edit
      </Button>
    </div>
  );
}

function EmptyStaff({ tab, onAdd }: { tab: StaffTab; onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <UsersIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-title text-ink">
        {tab === "active" ? "No active staff yet" : "No deactivated staff"}
      </p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {tab === "active"
          ? "Add staff accounts so employees and admins can sign in."
          : "Deactivated staff appear here. Their sales history stays and you can reactivate them any time."}
      </p>
      {tab === "active" && (
        <Button type="button" variant="secondary" onClick={onAdd} className="mt-2">
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Add staff
        </Button>
      )}
    </div>
  );
}

function StaffError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const notice = problemNotice(error);
  return (
    <Callout tone={noticeTone(notice.kind)}>
      <NoticeIcon kind={notice.kind} strokeWidth={2} />
      <CalloutTitle>{notice.title}</CalloutTitle>
      <CalloutDescription>{notice.description}</CalloutDescription>
      <CalloutActions>
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </CalloutActions>
    </Callout>
  );
}
