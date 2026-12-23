import {
  useListChinaOrders,
  type ChinaOrderStatus,
  type ChinaOrderSummary,
  type ChinaPlatform,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { buttonVariants } from "@solid-tech/ui/components/button";
import { Card } from "@solid-tech/ui/components/card";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { Select } from "@solid-tech/ui/components/select";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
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
import { PackageIcon, PlusIcon } from "lucide-react";
import { useRef } from "react";
import { AddAction } from "@/components/add-action";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { BuyingHeader } from "@/features/receiving/buying-header";
import {
  chinaOrderStatusTone,
  formatChinaOrderDate,
  formatChinaOrderStatus,
} from "@/features/receiving/china-order-labels";
import { CHINA_PLATFORM_OPTIONS, formatChinaPlatform } from "@/features/receiving/platform-labels";
import { formatCny, formatCount, formatUsd } from "@/lib/format";
import { openOnRowClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";

type StatusFilter = "all" | ChinaOrderStatus;
type PlatformFilter = "all" | ChinaPlatform;

// Below xl the date sits under the order number, leaving room for money columns.
const FROM_XL = "hidden xl:table-cell";
const SKELETON_COLUMNS = [
  {},
  {},
  { className: FROM_XL },
  { numeric: true },
  { numeric: true },
  { numeric: true },
];

/** Admin-only China orders list with live CNY balance summary (business-flow, step 3). */
export function ChinaOrdersPage({
  status,
  platform,
  page,
  size,
}: {
  status?: ChinaOrderStatus;
  platform?: ChinaPlatform;
  page: number;
  size: number;
}) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate({ from: "/buying/orders/" });

  const ordersQuery = useListChinaOrders(
    { status, platform, page, size },
    { query: { placeholderData: keepPreviousData } },
  );
  const data = ordersQuery.data;

  const updateSearch = (next: {
    status?: ChinaOrderStatus | undefined;
    platform?: ChinaPlatform | undefined;
    page?: number;
  }) => {
    void navigate({
      search: (prev) => ({ ...prev, ...next }),
      replace: true,
    });
  };

  const statusValue: StatusFilter = status ?? "all";
  const platformValue: PlatformFilter = platform ?? "all";
  const hasFilters = status !== undefined || platform !== undefined;

  return (
    <div className="flex flex-col gap-4 pb-tabbar md:pb-0">
      <BuyingHeader
        titleRef={titleRef}
        ordersCount={data && !hasFilters ? data.totalItems : undefined}
        actions={<AddAction label="New order" to="/buying/orders/new" />}
      />

      {ordersQuery.isError && (
        <LoadError
          error={ordersQuery.error}
          isStale={data !== undefined}
          isRetrying={ordersQuery.isFetching}
          onRetry={() => void ordersQuery.refetch()}
        />
      )}

      {data ? (
        <>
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

          <div className="flex flex-wrap items-center justify-between gap-3">
            <ChipGroup
              aria-label="Filter by status"
              value={statusValue}
              onValueChange={(next) =>
                updateSearch({
                  status: next === "all" ? undefined : (next as ChinaOrderStatus),
                  page: 0,
                })
              }
            >
              <Chip value="all">All</Chip>
              <Chip value="ordered">Ordered</Chip>
              <Chip value="arrived">Arrived</Chip>
              <Chip value="cancelled">Cancelled</Chip>
            </ChipGroup>

            <Select
              aria-label="Filter by platform"
              value={platformValue}
              onChange={(event) => {
                const value = event.target.value as PlatformFilter;
                updateSearch({
                  platform: value === "all" ? undefined : value,
                  page: 0,
                });
              }}
              className="w-full sm:w-44"
            >
              <option value="all">All platforms</option>
              {CHINA_PLATFORM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <Card>
            <RefetchDim isStale={ordersQuery.isPlaceholderData}>
              {data.items.length === 0 ? (
                <EmptyChinaOrders hasFilters={hasFilters} />
              ) : (
                <ChinaOrderRows
                  items={data.items}
                  onOpen={(orderId) =>
                    void navigate({ to: "/buying/orders/$id", params: { id: String(orderId) } })
                  }
                />
              )}
            </RefetchDim>
            <Pager
              page={page}
              shown={data}
              noun="order"
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            />
          </Card>
        </>
      ) : (
        !ordersQuery.isError && (
          <>
            <Skeleton className="h-24 rounded-lg" />
            <Card>
              <ListSkeleton
                label="Loading China orders…"
                header={<ChinaOrdersTableHead />}
                columns={SKELETON_COLUMNS}
                photo={false}
              />
            </Card>
          </>
        )
      )}
    </div>
  );
}

function EmptyChinaOrders({ hasFilters }: { hasFilters: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <PackageIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-balance text-ink">
        {hasFilters ? "No matching China orders" : "No China orders yet"}
      </p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {hasFilters
          ? "Try clearing the status or platform filter."
          : "Enter each Pinduoduo, Taobao or 1688 order to lock its CNY rate and track what is coming."}
      </p>
      {!hasFilters && (
        <Link
          to="/buying/orders/new"
          className={cn(buttonVariants({ variant: "secondary" }), "mt-2")}
        >
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          New order
        </Link>
      )}
    </div>
  );
}

function ChinaOrdersTableHead() {
  return (
    <TableRow>
      <TableHead className="w-2/5">Order</TableHead>
      <TableHead>Status</TableHead>
      <TableHead className={cn(FROM_XL, "w-44")}>Ordered</TableHead>
      <TableHead numeric>Items</TableHead>
      <TableHead numeric>Total (CNY)</TableHead>
      <TableHead numeric>Cost (USD)</TableHead>
    </TableRow>
  );
}

function formatLineSummary(order: ChinaOrderSummary): string {
  const units = `${formatCount(order.totalQuantity)} ${order.totalQuantity === 1 ? "unit" : "units"}`;
  return `${formatCount(order.itemCount)} ${order.itemCount === 1 ? "line" : "lines"} · ${units}`;
}

function ChinaOrderRows({
  items,
  onOpen,
}: {
  items: ChinaOrderSummary[];
  onOpen: (orderId: number) => void;
}) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <ChinaOrdersTableHead />
          </TableHeader>
          <TableBody>
            {items.map((order) => {
              const cancelled = order.status === "cancelled";
              return (
                <TableRow
                  key={order.id}
                  onClick={openOnRowClick(() => onOpen(order.id))}
                  className={cn("cursor-pointer hover:bg-shelf", cancelled && "text-ink-muted")}
                >
                  <TableCell className="max-w-0 whitespace-normal">
                    <div className="flex flex-col gap-1">
                      <Link
                        to="/buying/orders/$id"
                        params={{ id: String(order.id) }}
                        className={cn(
                          "type-label break-all no-underline hover:text-primary",
                          cancelled ? "text-ink-muted" : "text-ink",
                        )}
                      >
                        {order.platformOrderNo}
                      </Link>
                      <span className="type-caption text-ink-muted">
                        {formatChinaPlatform(order.platform)}
                        <span className="xl:hidden">
                          {" "}
                          · {formatChinaOrderDate(order.orderedOn)}
                        </span>
                        {order.trackingCount > 0 && (
                          <span> · {formatCount(order.trackingCount)} tracking</span>
                        )}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge tone={chinaOrderStatusTone(order.status)}>
                      {formatChinaOrderStatus(order.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className={cn(FROM_XL, "whitespace-normal")}>
                    <span className="block type-body-sm text-ink">
                      {formatChinaOrderDate(order.orderedOn)}
                    </span>
                    <span className="block type-caption wrap-break-word text-ink-muted">
                      {order.createdByName}
                    </span>
                  </TableCell>
                  <TableCell numeric className="text-ink-muted">
                    {formatCount(order.totalQuantity)}
                  </TableCell>
                  <TableCell numeric className="font-semibold">
                    {formatCny(order.totalCny)}
                  </TableCell>
                  <TableCell numeric className="text-ink-muted">
                    {formatUsd(order.totalUsd)}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y divide-line md:hidden">
        {items.map((order) => (
          <li
            key={order.id}
            onClick={openOnRowClick(() => onOpen(order.id))}
            className="flex cursor-pointer flex-col gap-2 p-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to="/buying/orders/$id"
                  params={{ id: String(order.id) }}
                  className="type-label break-all text-ink no-underline hover:text-primary"
                >
                  {order.platformOrderNo}
                </Link>
                <p className="type-caption text-ink-muted">
                  {formatChinaPlatform(order.platform)} · {formatChinaOrderDate(order.orderedOn)}
                </p>
              </div>
              <Badge tone={chinaOrderStatusTone(order.status)}>
                {formatChinaOrderStatus(order.status)}
              </Badge>
            </div>
            <div className="flex items-baseline justify-between gap-3 type-body-sm tabular-nums">
              <span className="type-caption text-ink-muted">{formatLineSummary(order)}</span>
              <span className="font-semibold text-ink">
                {formatCny(order.totalCny)}{" "}
                <span className="font-normal text-ink-muted">({formatUsd(order.totalUsd)})</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
