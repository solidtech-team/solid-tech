import {
  useListStock,
  type StockFilter,
  type StockItem,
  type StockMovement,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { Card } from "@solid-tech/ui/components/card";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { keepPreviousData } from "@tanstack/react-query";
import { Link, linkOptions, useNavigate, useSearch } from "@tanstack/react-router";
import { PackageIcon, SearchIcon } from "lucide-react";
import { useRef, type MouseEvent, type ReactNode } from "react";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { SearchBox } from "@/components/search-box";
import { Change, ReasonBadge } from "@/features/inventory/movements-panel";
import { formatCount } from "@/lib/format";
import { formatShopDateTime } from "@/lib/phnom-penh-time";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

const FILTERS: { value: StockFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "out", label: "Out of stock" },
  { value: "reserved", label: "Reserved" },
];

/** Every variant with its stock on hand, reserved and available (business-flow, Stock ledger). */
export function StockPage({ q, show, page }: { q: string; show: StockFilter; page: number }) {
  const query = q.trim();
  const navigate = useNavigate({ from: "/stock/" });
  const stockQuery = useListStock(
    { q: query, show, page, size: PAGE_SIZE },
    // The old rows stay, dimmed, while a new search or filter loads, so the page doesn't jump.
    // Their count and empty state don't: they would describe the new search wrongly.
    { query: { placeholderData: keepPreviousData } },
  );

  const updateSearch = (next: { q?: string; show?: StockFilter; page?: number }) =>
    void navigate({
      search: (prev) => {
        const merged = { ...prev, page: 0, ...next };
        return {
          q: merged.q || undefined,
          show: merged.show === "all" ? undefined : merged.show,
          page: merged.page || undefined,
        };
      },
      replace: true,
    });

  const data = stockQuery.data;
  const isFiltered = query !== "" || show !== "all";
  // Nothing to keep on screen while it loads: the first load, or a new filter after an empty one.
  const isFirstLoad = !data || (stockQuery.isPlaceholderData && data.items.length === 0);

  // An empty state's button goes away once it's pressed, so the focus moves to the page's title.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const leaveEmptyState = (next: { q?: string; show?: StockFilter; page?: number }) => {
    updateSearch(next);
    titleRef.current?.focus();
  };

  return (
    <div className="flex flex-col gap-4">
      {/* What is shown sits beside the title, so the list doesn't move when a filter turns on. */}
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1 md:min-h-control-md md:content-center">
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="type-page-title text-balance text-ink outline-none"
        >
          Stock
        </h1>
        {/* With no filter the list's footer has the count, so it is only read out. */}
        <p
          role="status"
          className={cn(
            "min-w-0 type-body-sm wrap-anywhere text-pretty text-ink-muted",
            !isFiltered && "sr-only",
          )}
        >
          {/* On a first load the skeleton says it. */}
          {!isFirstLoad &&
            (stockQuery.isPlaceholderData
              ? "Loading stock…"
              : summary(data.totalItems, show, query))}
        </p>
      </header>

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 md:px-5 lg:flex-row lg:items-center lg:justify-between">
          <SearchBox
            value={q}
            onSearch={(next) => updateSearch({ q: next })}
            label="Search stock by product or variant name"
            placeholder="Search by name or variant…"
          />
          <ChipGroup
            aria-label="Show"
            className="lg:shrink-0"
            value={show}
            onValueChange={(next) => updateSearch({ show: next })}
          >
            {FILTERS.map((filter) => (
              <Chip key={filter.value} value={filter.value}>
                {filter.label}
              </Chip>
            ))}
          </ChipGroup>
        </div>

        {stockQuery.isError && (
          <LoadError
            error={stockQuery.error}
            isStale={data !== undefined}
            isRetrying={stockQuery.isFetching}
            onRetry={() => void stockQuery.refetch()}
          />
        )}
        {stockQuery.isError && !data ? null : isFirstLoad ? (
          <ListSkeleton
            label="Loading stock…"
            header={<StockTableHead />}
            columns={SKELETON_COLUMNS}
          />
        ) : (
          <RefetchDim isStale={stockQuery.isPlaceholderData}>
            {data.items.length > 0 ? (
              <StockRows items={data.items} />
            ) : data.totalItems > 0 ? (
              <EmptyState
                icon={<PackageIcon className="size-6" strokeWidth={2} />}
                title="Nothing on this page"
                action={
                  <Button variant="secondary" onClick={() => leaveEmptyState({ page: 0 })}>
                    Go to first page
                  </Button>
                }
              >
                The list got shorter. The first page has the variants that are left.
              </EmptyState>
            ) : query ? (
              <NoMatches
                query={query}
                show={show}
                onClear={() => leaveEmptyState({ q: "", show: "all" })}
              />
            ) : show === "all" ? (
              <NoVariants />
            ) : (
              <EmptyState
                icon={<PackageIcon className="size-6" strokeWidth={2} />}
                title={show === "out" ? "Nothing is out of stock" : "Nothing is reserved"}
                action={
                  <Button variant="secondary" onClick={() => leaveEmptyState({ show: "all" })}>
                    Show all variants
                  </Button>
                }
              >
                {show === "out"
                  ? "Every variant has at least one unit to sell."
                  : "Units held for a website order appear here until it’s paid or the hold ends."}
              </EmptyState>
            )}
            <Pager
              page={page}
              shown={data}
              noun="variant"
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            />
          </RefetchDim>
        )}
      </Card>
    </div>
  );
}

function summary(totalItems: number, show: StockFilter, query: string): string {
  const variants = `${formatCount(totalItems)} ${totalItems === 1 ? "variant" : "variants"}`;
  const filter = { all: "", out: " out of stock", reserved: " with units reserved" }[show];
  return `${variants}${filter}${query ? ` matching “${query}”` : ""}.`;
}

const ARCHIVED_HEADING = "Archived, not for sale";

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** The stock list's search when a row was opened, so the way back restores it. */
    stockSearch?: { q?: string; show?: StockFilter; page?: number };
  }
}

/** The link to a variant's own stock page. */
function useVariantLink(item: StockItem) {
  const stockSearch = useSearch({ from: "/_app/stock/" });
  return linkOptions({
    to: "/stock/$variantId",
    params: { variantId: String(item.variantId) },
    state: { stockSearch },
  });
}

// The date and reason of the last change are on the variant's own page, so they drop out below lg.
const FROM_LG = "hidden lg:table-cell";
const SKELETON_COLUMNS = [
  { className: FROM_LG },
  { numeric: true },
  { numeric: true },
  { numeric: true },
];

function StockTableHead() {
  return (
    <TableRow>
      <TableHead className="w-2/5">Variant</TableHead>
      <TableHead className={FROM_LG}>Last change</TableHead>
      <TableHead numeric>Reserved</TableHead>
      <TableHead numeric>On hand</TableHead>
      <TableHead numeric>Available</TableHead>
    </TableRow>
  );
}

/** Archived variants come last from the API; they get their own section so nobody sells them. */
function StockRows({ items }: { items: StockItem[] }) {
  const active = items.filter((item) => item.isActive);
  const archived = items.filter((item) => !item.isActive);
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <StockTableHead />
          </TableHeader>
          {active.length > 0 && (
            <TableBody>
              {active.map((item) => (
                <StockTableRow key={item.variantId} item={item} />
              ))}
            </TableBody>
          )}
          {archived.length > 0 && (
            <TableBody className="bg-surface-sunken">
              <TableRow>
                <TableHead colSpan={5} scope="rowgroup">
                  {ARCHIVED_HEADING}
                </TableHead>
              </TableRow>
              {archived.map((item) => (
                <StockTableRow key={item.variantId} item={item} />
              ))}
            </TableBody>
          )}
        </Table>
      </div>
      <div className="md:hidden">
        {active.length > 0 && <StackedRows items={active} />}
        {archived.length > 0 && (
          <section className="border-t border-line bg-surface-sunken first:border-t-0">
            <h2 className="px-4 pt-4 type-label text-ink-muted">{ARCHIVED_HEADING}</h2>
            <StackedRows items={archived} />
          </section>
        )}
      </div>
    </>
  );
}

function StockTableRow({ item }: { item: StockItem }) {
  const navigate = useNavigate();
  const variantLink = useVariantLink(item);

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    void navigate(variantLink);
  };

  return (
    <TableRow
      onClick={handleRowClick}
      className={cn("cursor-pointer hover:bg-shelf", !item.isActive && "text-ink-muted")}
    >
      <TableCell className="min-w-60 whitespace-normal wrap-anywhere">
        <Link {...variantLink} className="block no-underline">
          <VariantName item={item} />
        </Link>
      </TableCell>
      <TableCell className={FROM_LG}>
        {item.lastChange ? (
          <LastChange movement={item.lastChange} />
        ) : (
          <span className="text-ink-muted">None yet</span>
        )}
      </TableCell>
      <TableCell numeric className={item.reserved > 0 ? "text-primary" : "text-ink-muted"}>
        {formatCount(item.reserved)}
      </TableCell>
      <TableCell numeric>{formatCount(item.onHand)}</TableCell>
      <TableCell numeric>
        <span className="inline-flex items-center gap-3">
          <SaleState item={item} />
          {item.isActive && <span className="font-semibold">{formatCount(item.available)}</span>}
        </span>
      </TableCell>
    </TableRow>
  );
}

function StackedRows({ items }: { items: StockItem[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <StackedRow key={item.variantId} item={item} />
      ))}
    </ul>
  );
}

function StackedRow({ item }: { item: StockItem }) {
  return (
    <li>
      <Link
        {...useVariantLink(item)}
        className="flex flex-col gap-2 p-4 no-underline transition-control hover:bg-shelf"
      >
        <div className="flex items-start justify-between gap-3">
          <VariantName item={item} />
          <SaleState item={item} />
        </div>
        <p className="type-body-sm text-ink-muted tabular-nums">
          On hand <Figure item={item}>{item.onHand}</Figure>
          {item.reserved > 0 && (
            <>
              {" · "}Reserved{" "}
              <span className="font-semibold text-primary">{formatCount(item.reserved)}</span>
            </>
          )}
          {item.isActive && (
            <>
              {" · "}Available <Figure item={item}>{item.available}</Figure>
            </>
          )}
        </p>
      </Link>
    </li>
  );
}

function LastChange({ movement }: { movement: StockMovement }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <ReasonBadge movement={movement} />
        <Change movement={movement} />
      </div>
      <time dateTime={movement.createdAt} className="type-caption text-ink-muted tabular-nums">
        {formatShopDateTime(movement.createdAt)}
      </time>
    </div>
  );
}

/** Why a variant can't be sold; nothing when it can. */
export function SaleState({ item }: { item: StockItem }) {
  // The archived section has the badge's own background, so the badge takes the raised one.
  if (!item.isActive) return <Badge className="bg-surface-raised">Archived</Badge>;
  return item.available === 0 && <Badge tone="danger">Out of stock</Badge>;
}

function VariantName({ item }: { item: StockItem }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <PhotoTile
        src={item.thumbnailUrl}
        className={cn("size-10 rounded-sm", !item.isActive && "opacity-50")}
      />
      <div className="min-w-0 wrap-anywhere">
        <p
          translate="no"
          title={item.productName}
          className={cn("line-clamp-2 type-label", item.isActive ? "text-ink" : "text-ink-muted")}
        >
          {item.productName}
        </p>
        {item.variantLabel && <p className="type-caption text-ink-muted">{item.variantLabel}</p>}
      </div>
    </div>
  );
}

function Figure({ item, children }: { item: StockItem; children: number }) {
  return (
    <span className={cn("font-semibold", item.isActive && "text-ink")}>
      {formatCount(children)}
    </span>
  );
}

function NoMatches({
  query,
  show,
  onClear,
}: {
  query: string;
  show: StockFilter;
  onClear: () => void;
}) {
  const filter = FILTERS.find((option) => option.value === show && show !== "all");
  return (
    <EmptyState
      icon={<SearchIcon className="size-6" strokeWidth={2} />}
      title={`No variants match “${query}”`}
      action={
        <Button variant="secondary" onClick={onClear}>
          {filter ? "Clear search and filter" : "Clear search"}
        </Button>
      }
    >
      {filter
        ? `Only ${filter.label.toLowerCase()} variants were searched.`
        : "Try part of the product name, or an option like a color."}
    </EmptyState>
  );
}

function NoVariants() {
  const { role } = useStaffSession();
  return (
    <EmptyState
      icon={<PackageIcon className="size-6" strokeWidth={2} />}
      title="No variants yet"
      action={
        role === "admin" && (
          <Link to="/products/new" className={buttonVariants({ variant: "secondary" })}>
            New product
          </Link>
        )
      }
    >
      Each product’s variants appear here with their stock once an admin adds the product.
    </EmptyState>
  );
}

function EmptyState({
  icon,
  title,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        {icon}
      </span>
      <p className="type-section-title text-balance text-ink">{title}</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">{children}</p>
      {action}
    </div>
  );
}
