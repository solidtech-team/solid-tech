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
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, UsersIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { SettingsHeader } from "@/components/settings-header";
import { StaffSheet } from "@/features/staff/staff-sheet";
import { getStaffInitials } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

export function StaffPage() {
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);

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

  const { orderedAccounts, activeCount, deactivatedCount, activeAdminCount } = useMemo(() => {
    const active = accounts.filter((account) => account.isActive);
    const deactivated = accounts.filter((account) => !account.isActive);
    const admins = active.filter((account) => account.role === "admin").length;
    return {
      orderedAccounts: [...active, ...deactivated],
      activeCount: active.length,
      deactivatedCount: deactivated.length,
      activeAdminCount: admins,
    };
  }, [accounts]);

  const hasData = staffQuery.isSuccess;
  const countSummary = hasData
    ? `${activeCount} active, ${deactivatedCount} deactivated`
    : "Loading staff…";

  const openAddSheet = () => {
    setEditingStaff(null);
    setSheetOpen(true);
  };

  const openEditSheet = (account: StaffAccount) => {
    setEditingStaff(account);
    setSheetOpen(true);
  };

  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <SettingsHeader
        subtitle="Manage staff accounts, roles and password resets."
        staffCount={hasData ? activeCount : undefined}
      />

      {staffQuery.isError ? (
        <StaffError error={staffQuery.error} onRetry={() => void staffQuery.refetch()} />
      ) : (
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
          <Card className="overflow-hidden lg:col-span-2">
            <CardHeader className="border-b border-line py-4">
              <CardTitle>Staff</CardTitle>
              <CardDescription className="tabular-nums">{countSummary}</CardDescription>
              <CardAction>
                <Button onClick={openAddSheet}>
                  <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
                  Add staff member
                </Button>
              </CardAction>
            </CardHeader>

            {staffQuery.isPending ? (
              <div className="px-5 py-8 type-body-sm text-ink-muted">Loading staff…</div>
            ) : orderedAccounts.length === 0 ? (
              <EmptyStaff onAdd={openAddSheet} />
            ) : (
              <>
                {/* Stacked rows on phones (DESIGN.md "Admin > Tables": below 768px) */}
                <ul className="divide-y divide-line md:hidden">
                  {orderedAccounts.map((account) => {
                    const reactivating =
                      reactivateMutation.isPending &&
                      reactivateMutation.variables?.id === account.id;
                    return (
                      <li
                        key={account.id}
                        className={cn(
                          "flex flex-col gap-3 px-5 py-4",
                          !account.isActive && "text-ink-muted",
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <StaffAvatar fullName={account.fullName} active={account.isActive} />
                          <div className="min-w-0 flex-1">
                            <span className="block truncate type-label">{account.fullName}</span>
                            <span className="block truncate type-caption text-ink-muted">
                              @{account.username}
                            </span>
                            <StaffAccountFlag account={account} />
                          </div>
                          <StaffRoleBadge role={account.role} />
                        </div>

                        <div className="flex justify-end">
                          <StaffRowAction
                            account={account}
                            reactivating={reactivating}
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
                        <TableHead className="text-right">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orderedAccounts.map((account) => {
                        const reactivating =
                          reactivateMutation.isPending &&
                          reactivateMutation.variables?.id === account.id;
                        return (
                          <TableRow
                            key={account.id}
                            className={!account.isActive ? "text-ink-muted" : undefined}
                          >
                            <TableCell className="py-3">
                              <div className="flex items-start gap-3">
                                <StaffAvatar
                                  fullName={account.fullName}
                                  active={account.isActive}
                                />
                                <div className="min-w-0">
                                  <span className="block truncate type-label">
                                    {account.fullName}
                                  </span>
                                  <span className="block truncate type-caption text-ink-muted">
                                    @{account.username}
                                  </span>
                                  <StaffAccountFlag account={account} />
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="py-3">
                              <StaffRoleBadge role={account.role} />
                            </TableCell>
                            <TableCell className="py-3 text-right">
                              <StaffRowAction
                                account={account}
                                reactivating={reactivating}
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

          <Card>
            <CardHeader className="border-b border-line py-4">
              <CardTitle>What each role can do</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-5 py-5">
              <div className="flex flex-col gap-2">
                <div>
                  <StaffRoleBadge role="admin" />
                </div>
                <p className="type-body-sm text-pretty text-ink-muted">
                  Everything: costs, profit, reports, settings and staff. Decides discounts in the
                  admins&apos; Telegram group, and resets passwords.
                </p>
              </div>
              <div className="flex flex-col gap-2 border-t border-line pt-5">
                <div>
                  <StaffRoleBadge role="employee" />
                </div>
                <p className="type-body-sm text-pretty text-ink-muted">
                  Sells at the POS, handles orders, receives batches and records stock changes,
                  starts warranty claims. Never sees cost or profit, and sees only their own sales
                  total.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <StaffSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingStaff={editingStaff}
        activeAdminCount={activeAdminCount}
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

function StaffAccountFlag({ account }: { account: StaffAccount }) {
  if (!account.isActive) {
    return (
      <div className="mt-1">
        <Badge tone="neutral">Deactivated</Badge>
      </div>
    );
  }
  if (account.mustChangePassword) {
    return (
      <div className="mt-1">
        <Badge tone="warning">Temporary password</Badge>
      </div>
    );
  }
  return null;
}

function StaffRowAction({
  account,
  reactivating,
  onEdit,
  onReactivate,
}: {
  account: StaffAccount;
  reactivating: boolean;
  onEdit: (account: StaffAccount) => void;
  onReactivate: (id: number) => void;
}) {
  if (!account.isActive) {
    return (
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
    );
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={`Edit ${account.fullName}`}
      onClick={() => onEdit(account)}
    >
      Edit
    </Button>
  );
}

function EmptyStaff({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <UsersIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-title text-ink">No staff accounts yet</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        Add staff accounts so employees and admins can sign in.
      </p>
      <Button type="button" variant="secondary" onClick={onAdd} className="mt-2">
        <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
        Add staff member
      </Button>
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
