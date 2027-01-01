import {
  useListBatches,
  useListForwarders,
  type BatchStatus,
  type BatchSummary,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { Card } from "@solid-tech/ui/components/card";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { Select } from "@solid-tech/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { keepPreviousData } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { BoxesIcon, PlusIcon, SlidersHorizontalIcon } from "lucide-react";
import { useRef, useState } from "react";
import { AddAction } from "@/components/add-action";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { SearchBox } from "@/components/search-box";
import {
  batchStatusTone,
  formatBatchStatus,
  formatFeeBasisPhrase,
} from "@/features/receiving/batch-labels";
import { BuyingHeader } from "@/features/receiving/buying-header";
import { formatChinaOrderDate } from "@/features/receiving/china-order-labels";
import { CreateBatchSheet } from "@/features/receiving/create-batch-sheet";
import { formatCount, formatUsd } from "@/lib/format";
import { openOnRowClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | BatchStatus;

const FROM_LG = "hidden lg:table-cell";
const FROM_XL = "hidden xl:table-cell";

const SKELETON_COLUMNS = [
  {},
  {},
  {},
  { className: FROM_XL },
  { numeric: true },
  { numeric: true, className: FROM_LG },
  { numeric: true },
];

/** Admin-only Batches list under Buying (business-flow, step 4). */
export function BatchesPage({
  q = "",
  status,
  forwarderId,
  page,
  size,
}: {
  q?: string;
  status?: BatchStatus;
  forwarderId?: number;
  page: number;
  size: number;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate({ from: "/buying/batches/" });
  const [createOpen, setCreateOpen] = useState(false);
  const trimmedQuery = q.trim();

  const batchesQuery = useListBatches(
    {
      q: trimmedQuery.length > 0 ? trimmedQuery : undefined,
      status,
      forwarderId,
      page,
      size,
    },
    { query: { placeholderData: keepPreviousData } },
  );
  const forwardersQuery = useListForwarders();

  const data = batchesQuery.data;
  const forwarders = forwardersQuery.data ?? [];

  const updateSearch = (next: {
    q?: string;
    status?: BatchStatus | undefined;
    forwarderId?: number | undefined;
    page?: number;
  }) => {
    void navigate({
      search: (prev) => {
        const merged = { ...prev, ...next };
        if (next.q !== undefined) {
          const normalized = next.q.trim();
          merged.q = normalized.length > 0 ? normalized : undefined;
        }
        return merged;
      },
      replace: true,
    });
  };

  const leaveEmptyState = (next: {
    q?: string;
    status?: BatchStatus | undefined;
    forwarderId?: number | undefined;
    page: number;
  }) => {
    updateSearch(next);
    titleRef.current?.focus();
  };

  const statusValue: StatusFilter = status ?? "all";
  const forwarderValue = forwarderId !== undefined ? String(forwarderId) : "all";
  const hasFilters = trimmedQuery.length > 0 || status !== undefined || forwarderId !== undefined;

  return (
    <div className="flex flex-col gap-4">
      <BuyingHeader
        titleRef={titleRef}
        batchesCount={data && !hasFilters ? data.totalItems : undefined}
        actions={
          <>
            <Link
              to="/forwarders"
              className={cn(buttonVariants({ variant: "secondary" }), "hidden md:inline-flex")}
            >
              <SlidersHorizontalIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Manage forwarders
            </Link>
            <AddAction label="New batch" onClick={() => setCreateOpen(true)} />
          </>
        }
      />

      {batchesQuery.isError && (
        <LoadError
          error={batchesQuery.error}
          isStale={data !== undefined}
          isRetrying={batchesQuery.isFetching}
          onRetry={() => void batchesQuery.refetch()}
        />
      )}

      {forwardersQuery.isError && (
        <LoadError
          error={forwardersQuery.error}
          isStale={forwardersQuery.data !== undefined}
          isRetrying={forwardersQuery.isFetching}
          onRetry={() => void forwardersQuery.refetch()}
        />
      )}

      {data ? (
        <Card>
          <div className="flex flex-col gap-3 border-b border-line px-4 py-3 md:px-5 lg:flex-row lg:items-center lg:justify-between">
            <SearchBox
              value={q}
              onSearch={(next) => updateSearch({ q: next, page: 0 })}
              label="Search batches"
              placeholder="Batch code, tracking or forwarder"
            />

            <div className="-m-1 flex flex-wrap items-center gap-3 p-1 lg:flex-1 lg:flex-nowrap">
              <ChipGroup
                aria-label="Filter by status"
                className="max-w-full lg:shrink-0"
                value={statusValue}
                onValueChange={(next) =>
                  updateSearch({
                    status: next === "all" ? undefined : (next as BatchStatus),
                    page: 0,
                  })
                }
              >
                <Chip value="all">All</Chip>
                <Chip value="collecting">Collecting</Chip>
                <Chip value="sent">Sent</Chip>
                <Chip value="receiving">Needs costs</Chip>
                <Chip value="costed">Costed</Chip>
              </ChipGroup>

              <div className="w-full sm:w-44 lg:ms-auto lg:shrink-0">
                <Select
                  aria-label="Filter by forwarder"
                  value={forwarderValue}
                  onChange={(event) => {
                    const value = event.target.value;
                    updateSearch({
                      forwarderId: value === "all" ? undefined : Number(value),
                      page: 0,
                    });
                  }}
                  className="h-control-sm type-body-sm"
                >
                  <option value="all">All forwarders</option>
                  {forwarders.map((forwarder) => (
                    <option key={forwarder.id} value={String(forwarder.id)}>
                      {forwarder.name}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </div>

          <RefetchDim isStale={batchesQuery.isPlaceholderData}>
            {data.items.length === 0 ? (
              data.totalItems > 0 ? (
                <EmptyBatchesPage
                  totalItems={data.totalItems}
                  onGoToFirstPage={() => leaveEmptyState({ page: 0 })}
                />
              ) : (
                <EmptyBatches
                  hasFilters={hasFilters}
                  onCreate={() => setCreateOpen(true)}
                  onClearFilters={() =>
                    leaveEmptyState({
                      q: "",
                      status: undefined,
                      forwarderId: undefined,
                      page: 0,
                    })
                  }
                />
              )
            ) : (
              <BatchRows
                items={data.items}
                onOpen={(batchId) =>
                  void navigate({
                    to: "/buying/batches/$batchId",
                    params: { batchId: String(batchId) },
                  })
                }
              />
            )}
          </RefetchDim>

          <Pager
            page={page}
            shown={data}
            noun="batch"
            plural="batches"
            onPageChange={(nextPage) => updateSearch({ page: nextPage })}
          />
        </Card>
      ) : (
        !batchesQuery.isError && (
          <Card>
            <ListSkeleton
              label="Loading batches…"
              header={<BatchesTableHead />}
              columns={SKELETON_COLUMNS}
              photo={false}
            />
          </Card>
        )
      )}

      <div className="flex justify-end md:hidden">
        <Link to="/forwarders" className="type-label text-primary no-underline hover:underline">
          Manage forwarders
        </Link>
      </div>

      <CreateBatchSheet open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

// Text first, numbers last (DESIGN.md "Keeping things apart").
function BatchesTableHead() {
  return (
    <TableRow>
      <TableHead>Batch</TableHead>
      <TableHead>Forwarder</TableHead>
      <TableHead>Status</TableHead>
      <TableHead className={FROM_XL}>Sent</TableHead>
      <TableHead numeric>Parcels</TableHead>
      <TableHead numeric className={FROM_LG}>
        Weight (kg)
      </TableHead>
      <TableHead numeric>Fee (USD)</TableHead>
    </TableRow>
  );
}

function BatchRows({
  items,
  onOpen,
}: {
  items: BatchSummary[];
  onOpen: (batchId: number) => void;
}) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <BatchesTableHead />
          </TableHeader>
          <TableBody>
            {items.map((batch) => (
              <TableRow
                key={batch.id}
                onClick={openOnRowClick(() => onOpen(batch.id))}
                className="cursor-pointer hover:bg-shelf"
              >
                <TableCell className="min-w-44 whitespace-normal wrap-anywhere">
                  <div className="flex flex-col gap-1">
                    <Link
                      to="/buying/batches/$batchId"
                      params={{ batchId: String(batch.id) }}
                      className="type-label text-ink no-underline hover:text-primary"
                    >
                      {batch.batchCode}
                    </Link>
                    {batch.forwarderTracking && (
                      <span className="type-caption wrap-anywhere text-ink-muted tabular-nums">
                        {batch.forwarderTracking}
                      </span>
                    )}
                    {batch.sentOn && (
                      <span className="type-caption text-ink-muted xl:hidden">
                        Sent {formatChinaOrderDate(batch.sentOn)}
                      </span>
                    )}
                  </div>
                </TableCell>
                <TableCell className="whitespace-normal wrap-anywhere">
                  <span className="block type-body-sm text-ink">{batch.forwarderName}</span>
                  <span className="block type-caption text-ink-muted">
                    {formatFeeBasisPhrase(batch.feeBasis)}
                  </span>
                </TableCell>
                <TableCell>
                  <Badge tone={batchStatusTone(batch.status)}>
                    {formatBatchStatus(batch.status)}
                  </Badge>
                </TableCell>
                <TableCell className={cn(FROM_XL, "whitespace-normal text-ink-muted")}>
                  {batch.sentOn ? formatChinaOrderDate(batch.sentOn) : "—"}
                </TableCell>
                <TableCell numeric className="text-ink-muted">
                  {formatCount(batch.parcelCount)}
                </TableCell>
                <TableCell numeric className={cn(FROM_LG, "text-ink-muted")}>
                  {batch.totalWeightKg ?? "—"}
                </TableCell>
                <TableCell numeric className="font-semibold">
                  {batch.feeUsd ? formatUsd(batch.feeUsd) : "—"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y divide-line md:hidden">
        {items.map((batch) => (
          <li
            key={batch.id}
            onClick={openOnRowClick(() => onOpen(batch.id))}
            className="flex cursor-pointer flex-col gap-2 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to="/buying/batches/$batchId"
                  params={{ batchId: String(batch.id) }}
                  className="type-label text-ink no-underline hover:text-primary"
                >
                  {batch.batchCode}
                </Link>
                <p className="type-caption wrap-anywhere text-ink-muted">
                  {batch.forwarderName} · {formatFeeBasisPhrase(batch.feeBasis)}
                </p>
              </div>
              <Badge tone={batchStatusTone(batch.status)}>{formatBatchStatus(batch.status)}</Badge>
            </div>

            {batch.forwarderTracking && (
              <p className="line-clamp-1 type-caption text-ink-muted tabular-nums">
                {batch.forwarderTracking}
              </p>
            )}

            <div className="flex items-baseline justify-between gap-3 type-body-sm tabular-nums">
              <span className="type-caption text-ink-muted">
                {formatCount(batch.parcelCount)} {batch.parcelCount === 1 ? "parcel" : "parcels"}
                {batch.totalWeightKg ? ` · ${batch.totalWeightKg} kg` : ""}
              </span>
              <span className="font-semibold text-ink">
                {batch.feeUsd ? formatUsd(batch.feeUsd) : "—"}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function EmptyBatchesPage({
  totalItems,
  onGoToFirstPage,
}: {
  totalItems: number;
  onGoToFirstPage: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <BoxesIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-ink">Nothing on this page</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        There {totalItems === 1 ? "is 1 batch" : `are ${totalItems} batches`}. Go back to the first
        page to see {totalItems === 1 ? "it" : "them"}.
      </p>
      <Button type="button" variant="secondary" onClick={onGoToFirstPage} className="mt-2">
        Go to first page
      </Button>
    </div>
  );
}

function EmptyBatches({
  hasFilters,
  onCreate,
  onClearFilters,
}: {
  hasFilters: boolean;
  onCreate: () => void;
  onClearFilters: () => void;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <BoxesIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-balance text-ink">
        {hasFilters ? "No matching batches" : "No batches yet"}
      </p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {hasFilters
          ? "Try a different search or clear the filters."
          : "Group ordered China orders into a forwarder batch so staff can receive them and fees can be split."}
      </p>
      {hasFilters ? (
        <Button type="button" variant="secondary" onClick={onClearFilters} className="mt-2">
          Clear filters
        </Button>
      ) : (
        <Button type="button" variant="secondary" onClick={onCreate} className="mt-2">
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          New batch
        </Button>
      )}
    </div>
  );
}
