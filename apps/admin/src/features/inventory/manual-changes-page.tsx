import { useListManualStockChanges, type ManualStockChange } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { Card } from "@solid-tech/ui/components/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { keepPreviousData } from "@tanstack/react-query";
import { Link, linkOptions, useNavigate } from "@tanstack/react-router";
import { HistoryIcon } from "lucide-react";
import { useRef } from "react";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { Change, ReasonBadge } from "@/features/inventory/movements-panel";
import { StockHeader } from "@/features/inventory/stock-header";
import { EmptyState, VariantName } from "@/features/inventory/stock-page";
import { formatCount } from "@/lib/format";
import { formatShopDateTime } from "@/lib/phnom-penh-time";
import { openOnRowClick } from "@/lib/row-click";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/**
 * Every count correction, damaged unit and gift, newest first, for admins. Manual changes should
 * be rare, so admins look at each one (business-flow, Stock ledger).
 */
export function ManualChangesPage({ page }: { page: number }) {
  const navigate = useNavigate({ from: "/stock/manual-changes" });
  const changesQuery = useListManualStockChanges(
    { page, size: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData } },
  );
  const data = changesQuery.data;
  const goToPage = (nextPage: number) =>
    void navigate({ search: { page: nextPage || undefined }, replace: true });
  // The empty page's button goes away once it's pressed, so the focus moves to the title.
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <div className="flex flex-col gap-4">
      <StockHeader titleRef={titleRef} />
      <Card>
        {changesQuery.isError && (
          <LoadError
            error={changesQuery.error}
            isStale={data !== undefined}
            isRetrying={changesQuery.isFetching}
            onRetry={() => void changesQuery.refetch()}
          />
        )}
        {changesQuery.isError && !data ? null : !data ? (
          <ListSkeleton
            label="Loading manual changes…"
            header={<ChangesTableHead />}
            columns={SKELETON_COLUMNS}
          />
        ) : (
          <RefetchDim isStale={changesQuery.isPlaceholderData}>
            {data.items.length > 0 ? (
              <>
                {/* What the tab's count means, so it isn't read as the total. */}
                <p className="border-b border-line px-4 py-3 type-body-sm text-ink-muted md:px-5">
                  {data.recentCount === 0
                    ? "None in the last 7 days"
                    : `${formatCount(data.recentCount)} in the last 7 days`}
                </p>
                <ChangeRows items={data.items} />
              </>
            ) : data.totalItems > 0 ? (
              <EmptyState
                icon={<HistoryIcon className="size-6" strokeWidth={2} />}
                title="Nothing on this page"
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      goToPage(0);
                      titleRef.current?.focus();
                    }}
                  >
                    Go to first page
                  </Button>
                }
              >
                The first page has the newest changes.
              </EmptyState>
            ) : (
              <EmptyState
                icon={<HistoryIcon className="size-6" strokeWidth={2} />}
                title="No manual changes yet"
                action={null}
              >
                Count corrections, damaged units and gifts appear here, newest first.
              </EmptyState>
            )}
            <Pager page={page} shown={data} noun="change" onPageChange={goToPage} />
          </RefetchDim>
        )}
      </Card>
    </div>
  );
}

// Below 2xl the person's name sits under the date and the stock after drops out; it is on the
// variant's own page. A date from an earlier year is wider, and at xl it cut off the last column.
const FROM_LG = "hidden lg:table-cell";
const FROM_2XL = "hidden 2xl:table-cell";
const SKELETON_COLUMNS = [
  {},
  { className: FROM_LG },
  {},
  { className: FROM_2XL },
  { numeric: true },
  { numeric: true, className: FROM_2XL },
];

function ChangesTableHead() {
  return (
    <TableRow>
      <TableHead className="w-1/4">Variant</TableHead>
      <TableHead>When</TableHead>
      <TableHead className={FROM_LG}>What happened</TableHead>
      <TableHead className="w-1/3">Note</TableHead>
      <TableHead className={FROM_2XL}>By</TableHead>
      <TableHead numeric>Change</TableHead>
      <TableHead numeric className={FROM_2XL}>
        Stock after
      </TableHead>
    </TableRow>
  );
}

/** The variant's own stock page, with all of its history. */
const variantLink = (change: ManualStockChange) =>
  linkOptions({ to: "/stock/$variantId", params: { variantId: String(change.variantId) } });

const createdBy = (change: ManualStockChange) => change.movement.createdByName ?? "System";

function ChangeRows({ items }: { items: ManualStockChange[] }) {
  const navigate = useNavigate();
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <ChangesTableHead />
          </TableHeader>
          <TableBody>
            {items.map((change) => (
              <TableRow
                key={change.movement.id}
                onClick={openOnRowClick(() => void navigate(variantLink(change)))}
                className={cn(
                  "cursor-pointer hover:bg-shelf",
                  !change.isActive && "text-ink-muted",
                )}
              >
                <TableCell className="min-w-48 whitespace-normal wrap-anywhere">
                  <Link {...variantLink(change)} className="block no-underline">
                    <VariantName item={change} />
                  </Link>
                </TableCell>
                <TableCell className="text-ink-muted max-2xl:whitespace-normal">
                  <When change={change} />
                  <span className="block type-caption wrap-break-word 2xl:hidden">
                    {createdBy(change)}
                  </span>
                  <span className="mt-1 block lg:hidden">
                    <ReasonBadge movement={change.movement} />
                  </span>
                </TableCell>
                <TableCell className={FROM_LG}>
                  <ReasonBadge movement={change.movement} />
                </TableCell>
                <TableCell className="min-w-48 wrap-anywhere whitespace-normal">
                  {change.movement.note}
                </TableCell>
                <TableCell className={cn(FROM_2XL, "min-w-28 wrap-break-word whitespace-normal")}>
                  {createdBy(change)}
                </TableCell>
                <TableCell numeric>
                  <Change movement={change.movement} />
                </TableCell>
                <TableCell numeric className={FROM_2XL}>
                  {formatCount(change.movement.stockAfter)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {items.map((change) => (
          <li key={change.movement.id}>
            <Link
              {...variantLink(change)}
              className="flex flex-col gap-2 p-4 type-body-sm text-ink-muted no-underline transition-control hover:bg-shelf"
            >
              <VariantName item={change} />
              <div className="flex items-center justify-between gap-3">
                <ReasonBadge movement={change.movement} />
                <Change movement={change.movement} />
              </div>
              {change.movement.note && (
                <p className="wrap-anywhere text-ink">{change.movement.note}</p>
              )}
              <p className="min-w-0 wrap-anywhere">
                <When change={change} /> · {createdBy(change)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function When({ change }: { change: ManualStockChange }) {
  return (
    <time dateTime={change.movement.createdAt} className="whitespace-nowrap tabular-nums">
      {formatShopDateTime(change.movement.createdAt)}
    </time>
  );
}
