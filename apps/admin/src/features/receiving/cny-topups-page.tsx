import { useListCnyTopups, type CnyTopup } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { LockIcon, PlusIcon, WalletIcon } from "lucide-react";
import { useRef, useState } from "react";
import { AddAction } from "@/components/add-action";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { BuyingHeader } from "@/features/receiving/buying-header";
import { CnyTopupDialog } from "@/features/receiving/cny-topup-dialog";
import { formatCny, formatUsd } from "@/lib/format";
import { openOnRowClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

// Below xl the person's name sits under the date, so the note gets the room.
const FROM_XL = "hidden xl:table-cell";
const SKELETON_COLUMNS = [
  {},
  { className: FROM_XL },
  { numeric: true },
  { numeric: true },
  { numeric: true },
];

/** Displays a 6-decimal server rate trimmed down to 2–6 decimals (e.g. "6.560000" -> "6.56"). */
export function formatTopupRate(raw: string): string {
  const [intPart, fracPart] = raw.split(".");
  if (!fracPart) return raw;
  let trimmed = fracPart.replace(/0+$/, "");
  if (trimmed.length < 2) {
    trimmed = fracPart.slice(0, 2);
  }
  return `${intPart}.${trimmed}`;
}

export function formatTopupDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  return dateFormatter.format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
}

/** Admin-only CNY Alipay top-ups, balance and weighted average rate (business-flow, step 2). */
export function CnyTopupsPage() {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTopup, setEditingTopup] = useState<CnyTopup | null>(null);
  const topupsQuery = useListCnyTopups();
  const data = topupsQuery.data;

  const openAddDialog = () => {
    setEditingTopup(null);
    setDialogOpen(true);
  };

  const openEditDialog = (topup: CnyTopup) => {
    setEditingTopup(topup);
    setDialogOpen(true);
  };

  const handleDialogOpenChange = (open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setEditingTopup(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <BuyingHeader
        titleRef={titleRef}
        topupsCount={data?.items.length}
        actions={<AddAction label="Add top-up" onClick={openAddDialog} />}
      />

      {topupsQuery.isError && (
        <LoadError
          error={topupsQuery.error}
          isStale={data !== undefined}
          isRetrying={topupsQuery.isFetching}
          onRetry={() => void topupsQuery.refetch()}
        />
      )}

      {data ? (
        <>
          {/* Money values don't fit two to a row on a phone, so each figure takes a full row. */}
          <FigureStrip label="CNY balance summary">
            <FigureItem
              label="CNY balance"
              value={formatCny(data.balance.cnyBalance)}
              footnote="Available in Alipay"
              className="max-md:col-span-2"
            />
            <FigureItem
              label="USD value"
              value={formatUsd(data.balance.usdValue)}
              footnote="Cost of remaining CNY"
              className="max-md:col-span-2 max-md:border-t md:border-l"
            />
            <FigureItem
              label="Average rate"
              value={data.balance.averageRate ?? "—"}
              footnote={data.balance.averageRate ? "CNY per 1 USD" : "Add a top-up to set the rate"}
              className="max-md:col-span-2 max-md:border-t md:border-l"
            />
          </FigureStrip>

          <Card>
            {data.items.length === 0 ? (
              <EmptyTopups onAdd={openAddDialog} />
            ) : (
              <TopupRows items={data.items} onEdit={openEditDialog} />
            )}

            <CardFooter className="justify-start">
              <p className="type-body-sm text-pretty text-ink-muted">
                Top-ups lock once a China order is saved after them.
              </p>
            </CardFooter>
          </Card>
        </>
      ) : (
        !topupsQuery.isError && (
          <>
            <Skeleton className="h-24 rounded-lg" />
            <Card>
              <ListSkeleton
                label="Loading CNY top-ups…"
                header={<TopupsTableHead />}
                columns={SKELETON_COLUMNS}
                photo={false}
              />
            </Card>
          </>
        )
      )}

      <CnyTopupDialog
        open={dialogOpen}
        onOpenChange={handleDialogOpenChange}
        topup={editingTopup}
      />
    </div>
  );
}

function EmptyTopups({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <WalletIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-balance text-ink">No top-ups yet</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        Record your first USD-to-CNY top-up to track the Alipay balance and weighted average rate.
      </p>
      <Button type="button" variant="secondary" onClick={onAdd} className="mt-2">
        <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
        Add top-up
      </Button>
    </div>
  );
}

function TopupsTableHead() {
  return (
    <TableRow>
      <TableHead className="xl:w-44">Date</TableHead>
      <TableHead className="max-xl:w-full">Note</TableHead>
      <TableHead className={cn(FROM_XL, "w-50")}>Recorded by</TableHead>
      <TableHead numeric>USD exchanged</TableHead>
      <TableHead numeric>CNY received</TableHead>
      <TableHead numeric>Rate</TableHead>
    </TableRow>
  );
}

function TopupDate({ topup, onEdit }: { topup: CnyTopup; onEdit: (topup: CnyTopup) => void }) {
  const formatted = formatTopupDate(topup.toppedUpOn);
  if (topup.editable) {
    return (
      <button
        type="button"
        aria-label={`Edit top-up from ${formatted}`}
        onClick={() => onEdit(topup)}
        className="cursor-pointer text-left type-label text-ink hover:text-primary"
      >
        {formatted}
      </button>
    );
  }
  return (
    <span
      title="Locked: a China order was saved after this top-up"
      className="inline-flex items-center gap-1 type-label text-ink"
    >
      <span>{formatted}</span>
      <LockIcon className="size-4 shrink-0 text-danger" strokeWidth={2} aria-hidden="true" />
      <span className="sr-only">Locked</span>
    </span>
  );
}

function TopupRows({ items, onEdit }: { items: CnyTopup[]; onEdit: (topup: CnyTopup) => void }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TopupsTableHead />
          </TableHeader>
          <TableBody>
            {items.map((topup) => (
              <TableRow
                key={topup.id}
                onClick={topup.editable ? openOnRowClick(() => onEdit(topup)) : undefined}
                className={topup.editable ? "cursor-pointer hover:bg-shelf" : undefined}
              >
                <TableCell className="max-xl:whitespace-normal">
                  <TopupDate topup={topup} onEdit={onEdit} />
                  <span className="block type-caption wrap-break-word text-ink-muted xl:hidden">
                    {topup.createdByName}
                  </span>
                </TableCell>
                <TableCell className="min-w-32 wrap-anywhere whitespace-normal text-ink-muted">
                  {topup.note ?? "—"}
                </TableCell>
                <TableCell
                  className={cn(
                    FROM_XL,
                    "min-w-28 wrap-break-word whitespace-normal text-ink-muted",
                  )}
                >
                  {topup.createdByName}
                </TableCell>
                <TableCell numeric>{formatUsd(topup.usdAmount)}</TableCell>
                <TableCell numeric className="font-semibold">
                  {formatCny(topup.cnyAmount)}
                </TableCell>
                <TableCell numeric className="text-ink-muted">
                  {formatTopupRate(topup.rate)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y divide-line md:hidden">
        {items.map((topup) => (
          <li
            key={topup.id}
            onClick={topup.editable ? openOnRowClick(() => onEdit(topup)) : undefined}
            className={cn("flex flex-col gap-2 p-4", topup.editable && "cursor-pointer")}
          >
            <div className="flex items-center justify-between gap-3">
              <TopupDate topup={topup} onEdit={onEdit} />
              <span className="type-label text-ink tabular-nums">{formatCny(topup.cnyAmount)}</span>
            </div>
            {topup.note && <p className="type-body-sm wrap-anywhere text-ink">{topup.note}</p>}
            <p className="type-caption text-ink-muted tabular-nums">
              {formatUsd(topup.usdAmount)} · Rate {formatTopupRate(topup.rate)} ·{" "}
              <span className="wrap-break-word">{topup.createdByName}</span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
