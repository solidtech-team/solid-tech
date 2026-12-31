import {
  getListForwardersQueryKey,
  problemNotice,
  useListForwarders,
  useUnarchiveForwarder,
  type Forwarder,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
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
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, TruckIcon } from "lucide-react";
import { useRef, useState } from "react";
import { AddAction } from "@/components/add-action";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { SettingsHeader } from "@/components/settings-header";
import { formatFeeBasis } from "@/features/receiving/batch-labels";
import { ForwarderSheet } from "@/features/receiving/forwarder-sheet";
import { openOnRowClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";

const FROM_LG = "hidden lg:table-cell";

/** Admin-only Forwarders management tab under Settings (business-flow, step 4). */
export function ForwardersPage() {
  const queryClient = useQueryClient();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingForwarder, setEditingForwarder] = useState<Forwarder | null>(null);

  const forwardersQuery = useListForwarders();
  const unarchiveMutation = useUnarchiveForwarder({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListForwardersQueryKey() });
        titleRef.current?.focus({ preventScroll: true });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const hasData = forwardersQuery.data !== undefined;
  const forwarders = forwardersQuery.data ?? [];
  const activeForwarders = forwarders.filter((f) => f.isActive);
  const orderedForwarders = [...activeForwarders, ...forwarders.filter((f) => !f.isActive)];

  const openAddSheet = () => {
    setEditingForwarder(null);
    setSheetOpen(true);
  };

  const rowActions = {
    onEdit: (forwarder: Forwarder) => {
      setEditingForwarder(forwarder);
      setSheetOpen(true);
    },
    onUnarchive: (id: number) => unarchiveMutation.mutate({ id }),
    unarchivingId: unarchiveMutation.isPending ? unarchiveMutation.variables.id : null,
  };

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader
        titleRef={titleRef}
        forwardersCount={hasData ? activeForwarders.length : undefined}
        actions={<AddAction label="Add forwarder" onClick={openAddSheet} />}
      />

      <Card>
        {forwardersQuery.isError && (
          <LoadError
            error={forwardersQuery.error}
            isStale={hasData}
            isRetrying={forwardersQuery.isFetching}
            onRetry={() => void forwardersQuery.refetch()}
          />
        )}

        {forwardersQuery.isError && !hasData ? null : !hasData ? (
          <ListSkeleton
            label="Loading forwarders…"
            header={<ForwardersTableHead />}
            columns={[{}, {}, { className: FROM_LG }, {}]}
            photo={false}
          />
        ) : orderedForwarders.length === 0 ? (
          <EmptyForwarders onAdd={openAddSheet} />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <ForwardersTableHead />
                </TableHeader>
                <TableBody>
                  {orderedForwarders.map((forwarder) => (
                    <ForwarderTableRow key={forwarder.id} forwarder={forwarder} {...rowActions} />
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {orderedForwarders.map((forwarder) => (
                <ForwarderStackedRow key={forwarder.id} forwarder={forwarder} {...rowActions} />
              ))}
            </ul>
          </>
        )}

        {hasData && (
          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              Forwarders are archived, never deleted, so existing batches keep their forwarder.
            </p>
          </CardFooter>
        )}
      </Card>

      <ForwarderSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingForwarder={editingForwarder}
      />
    </div>
  );
}

function ForwardersTableHead() {
  return (
    <TableRow>
      <TableHead className="w-2/5">Forwarder</TableHead>
      <TableHead>Charges by</TableHead>
      <TableHead className={FROM_LG}>Note</TableHead>
      <TableHead>Status</TableHead>
    </TableRow>
  );
}

interface ForwarderRowProps {
  forwarder: Forwarder;
  onEdit: (forwarder: Forwarder) => void;
  onUnarchive: (id: number) => void;
  unarchivingId: number | null;
}

function ForwarderTableRow({ forwarder, onEdit, onUnarchive, unarchivingId }: ForwarderRowProps) {
  const isUnarchiving = unarchivingId === forwarder.id;
  return (
    <TableRow
      onClick={forwarder.isActive ? openOnRowClick(() => onEdit(forwarder)) : undefined}
      className={forwarder.isActive ? "cursor-pointer hover:bg-shelf" : "text-ink-muted"}
    >
      <TableCell className="whitespace-normal wrap-anywhere">
        {forwarder.isActive ? (
          <button
            type="button"
            aria-label={`Edit ${forwarder.name}`}
            onClick={() => onEdit(forwarder)}
            className="cursor-pointer text-left type-label text-ink hover:text-primary"
          >
            {forwarder.name}
          </button>
        ) : (
          <span className="block type-label text-ink-muted">{forwarder.name}</span>
        )}
      </TableCell>
      <TableCell>
        <Badge tone="neutral" plain>
          {formatFeeBasis(forwarder.feeBasis)}
        </Badge>
      </TableCell>
      <TableCell className={cn(FROM_LG, "whitespace-normal wrap-anywhere text-ink-muted")}>
        {forwarder.note ?? "—"}
      </TableCell>
      <TableCell>
        <div className="flex items-center justify-between gap-2">
          {!forwarder.isActive && <Badge tone="neutral">Archived</Badge>}
          {!forwarder.isActive && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isUnarchiving}
              focusableWhenDisabled
              aria-label={`Unarchive ${forwarder.name}`}
              onClick={() => onUnarchive(forwarder.id)}
            >
              {isUnarchiving ? "Unarchiving…" : "Unarchive"}
            </Button>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function ForwarderStackedRow({ forwarder, onEdit, onUnarchive, unarchivingId }: ForwarderRowProps) {
  const isUnarchiving = unarchivingId === forwarder.id;
  return (
    <li
      onClick={forwarder.isActive ? openOnRowClick(() => onEdit(forwarder)) : undefined}
      className={cn(
        "flex items-start justify-between gap-3 p-4",
        forwarder.isActive ? "cursor-pointer" : "text-ink-muted",
      )}
    >
      <div className="min-w-0 flex-1 wrap-anywhere">
        {forwarder.isActive ? (
          <button
            type="button"
            aria-label={`Edit ${forwarder.name}`}
            onClick={() => onEdit(forwarder)}
            className="cursor-pointer text-left type-label text-ink hover:text-primary"
          >
            {forwarder.name}
          </button>
        ) : (
          <span className="block type-label text-ink-muted">{forwarder.name}</span>
        )}
        {forwarder.note && (
          <p className="mt-1 line-clamp-2 type-caption text-ink-muted">{forwarder.note}</p>
        )}
        {!forwarder.isActive && (
          <div className="mt-1">
            <Badge tone="neutral">Archived</Badge>
          </div>
        )}
      </div>

      <div className="flex shrink-0 flex-col items-end gap-2">
        <Badge tone="neutral" plain>
          {formatFeeBasis(forwarder.feeBasis)}
        </Badge>
        {!forwarder.isActive && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={isUnarchiving}
            focusableWhenDisabled
            aria-label={`Unarchive ${forwarder.name}`}
            onClick={() => onUnarchive(forwarder.id)}
          >
            {isUnarchiving ? "Unarchiving…" : "Unarchive"}
          </Button>
        )}
      </div>
    </li>
  );
}

function EmptyForwarders({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <TruckIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-ink">No forwarders yet</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        Add the forwarders that ship your China orders to Phnom Penh, such as LODA or CTT.
      </p>
      <Button type="button" variant="secondary" onClick={onAdd} className="mt-2">
        <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
        Add forwarder
      </Button>
    </div>
  );
}
