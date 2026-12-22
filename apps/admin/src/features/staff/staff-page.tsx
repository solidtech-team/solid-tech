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
  Card,
  CardContent,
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
import { useRef, useState } from "react";
import { AddAction } from "@/components/add-action";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { SettingsHeader } from "@/components/settings-header";
import { StaffSheet } from "@/features/staff/staff-sheet";
import { openOnRowClick } from "@/lib/row-click";
import { getStaffInitials } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

export function StaffPage() {
  const queryClient = useQueryClient();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffAccount | null>(null);

  const staffQuery = useListStaffAccounts();
  const reactivateMutation = useReactivateStaffAccount({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListStaffAccountsQueryKey() });
        // The pressed button goes away with the "Deactivated" badge.
        titleRef.current?.focus({ preventScroll: true });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const hasData = staffQuery.data !== undefined;
  const accounts = staffQuery.data ?? [];
  const activeAccounts = accounts.filter((account) => account.isActive);
  const orderedAccounts = [...activeAccounts, ...accounts.filter((account) => !account.isActive)];

  const openAddSheet = () => {
    setEditingStaff(null);
    setSheetOpen(true);
  };

  const rowActions = {
    onEdit: (account: StaffAccount) => {
      setEditingStaff(account);
      setSheetOpen(true);
    },
    onReactivate: (id: number) => reactivateMutation.mutate({ id }),
    reactivatingId: reactivateMutation.isPending ? reactivateMutation.variables.id : null,
  };

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        titleRef={titleRef}
        staffCount={hasData ? activeAccounts.length : undefined}
        actions={<AddAction label="Add staff member" onClick={openAddSheet} />}
      />

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          {staffQuery.isError && (
            <LoadError
              error={staffQuery.error}
              isStale={hasData}
              isRetrying={staffQuery.isFetching}
              onRetry={() => void staffQuery.refetch()}
            />
          )}
          {staffQuery.isError && !hasData ? null : !hasData ? (
            <ListSkeleton label="Loading staff…" header={<StaffTableHead />} columns={[{}, {}]} />
          ) : orderedAccounts.length === 0 ? (
            <EmptyStaff onAdd={openAddSheet} />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <StaffTableHead />
                  </TableHeader>
                  <TableBody>
                    {orderedAccounts.map((account) => (
                      <StaffTableRow key={account.id} account={account} {...rowActions} />
                    ))}
                  </TableBody>
                </Table>
              </div>

              <ul className="divide-y divide-line md:hidden">
                {orderedAccounts.map((account) => (
                  <StaffStackedRow key={account.id} account={account} {...rowActions} />
                ))}
              </ul>
            </>
          )}

          {hasData && (
            <CardFooter className="justify-start">
              <p className="type-body-sm text-pretty text-ink-muted">
                Staff are deactivated, never deleted, so their sales history stays.
              </p>
            </CardFooter>
          )}
        </Card>

        <Card>
          <CardHeader className="border-b border-line py-4">
            <CardTitle>What each role can do</CardTitle>
          </CardHeader>
          <CardContent className="py-4">
            <dl className="flex flex-col gap-4 type-body-sm text-pretty">
              <div className="flex flex-col gap-1">
                <dt className="type-label text-ink">Admin</dt>
                <dd className="text-ink-muted">
                  Everything: costs, profit, reports, settings and staff. Decides discounts in the
                  admins&apos; Telegram group, and resets passwords.
                </dd>
              </div>
              <div className="flex flex-col gap-1">
                <dt className="type-label text-ink">Employee</dt>
                <dd className="text-ink-muted">
                  Sells at the POS, handles orders, receives batches and records stock changes,
                  starts warranty claims. Never sees cost or profit, and sees only their own sales
                  total.
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      <StaffSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingStaff={editingStaff}
        activeAdminCount={activeAccounts.filter((account) => account.role === "admin").length}
      />
    </div>
  );
}

function StaffTableHead() {
  return (
    <TableRow>
      <TableHead className="w-full">Staff member</TableHead>
      <TableHead>Role</TableHead>
      <TableHead>Status</TableHead>
    </TableRow>
  );
}

interface StaffRowProps {
  account: StaffAccount;
  onEdit: (account: StaffAccount) => void;
  onReactivate: (id: number) => void;
  reactivatingId: number | null;
}

// An active person's row opens their account. A deactivated one has only Reactivate.
function StaffTableRow({ account, onEdit, ...reactivate }: StaffRowProps) {
  return (
    <TableRow
      onClick={account.isActive ? openOnRowClick(() => onEdit(account)) : undefined}
      className={account.isActive ? "cursor-pointer hover:bg-shelf" : "text-ink-muted"}
    >
      <TableCell className="min-w-60 whitespace-normal wrap-anywhere">
        <div className="flex items-center gap-3">
          <StaffAvatar fullName={account.fullName} active={account.isActive} />
          <div className="min-w-0">
            <StaffName account={account} onEdit={onEdit} />
          </div>
        </div>
      </TableCell>
      <TableCell>
        <StaffRoleBadge role={account.role} />
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-between gap-2">
          <StaffStatusBadge account={account} />
          <ReactivateButton account={account} {...reactivate} />
        </div>
      </TableCell>
    </TableRow>
  );
}

function StaffStackedRow({ account, onEdit, ...reactivate }: StaffRowProps) {
  return (
    <li
      onClick={account.isActive ? openOnRowClick(() => onEdit(account)) : undefined}
      className={cn(
        "flex items-start gap-3 p-4",
        account.isActive ? "cursor-pointer" : "text-ink-muted",
      )}
    >
      <StaffAvatar fullName={account.fullName} active={account.isActive} />
      <div className="min-w-0 flex-1 wrap-anywhere">
        <StaffName account={account} onEdit={onEdit} />
        <StaffStatusBadge account={account} className="mt-1" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <StaffRoleBadge role={account.role} />
        <ReactivateButton account={account} {...reactivate} />
      </div>
    </li>
  );
}

/** The name, which opens the account, and the username under it. */
function StaffName({ account, onEdit }: Pick<StaffRowProps, "account" | "onEdit">) {
  return (
    <>
      {account.isActive ? (
        <button
          type="button"
          aria-label={`Edit ${account.fullName}`}
          onClick={() => onEdit(account)}
          className="cursor-pointer text-left type-label hover:text-primary"
        >
          {account.fullName}
        </button>
      ) : (
        <span className="block type-label">{account.fullName}</span>
      )}
      <span className="block type-caption text-ink-muted">@{account.username}</span>
    </>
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
    <Badge tone="neutral" plain>
      {role === "admin" ? "Admin" : "Employee"}
    </Badge>
  );
}

/** Nothing for a person who can simply sign in. */
function StaffStatusBadge({ account, className }: { account: StaffAccount; className?: string }) {
  if (!account.isActive) return <Badge className={className}>Deactivated</Badge>;
  if (!account.mustChangePassword) return null;
  return (
    <Badge tone="warning" className={className}>
      Temporary password
    </Badge>
  );
}

function ReactivateButton({
  account,
  onReactivate,
  reactivatingId,
}: Omit<StaffRowProps, "onEdit">) {
  if (account.isActive) return null;
  const isReactivating = reactivatingId === account.id;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isReactivating}
      focusableWhenDisabled
      aria-label={`Reactivate ${account.fullName}`}
      onClick={() => onReactivate(account.id)}
    >
      {isReactivating ? "Reactivating…" : "Reactivate"}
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
      <p className="type-section-title text-ink">No staff accounts yet</p>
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
