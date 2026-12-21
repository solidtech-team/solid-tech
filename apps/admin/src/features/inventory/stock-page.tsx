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
import type { MouseEvent, ReactNode } from "react";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { SearchBox } from "@/components/search-box";
import { Change, ReasonBadge } from "@/features/inventory/movements-panel";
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

  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <header className="flex flex-col gap-1">
        <h1 className="type-headline text-balance text-ink">Stock</h1>
        <p role="status" className="type-body-sm text-pretty text-ink-muted">
          {data && !stockQuery.isPlaceholderData
            ? summary(data.totalItems, show, query)
            : stockQuery.isError
              ? "On hand, reserved and available for every variant."
              : "Loading stock…"}
        </p>
      </header>

      <Card className="overflow-hidden">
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
        {stockQuery.isError && !data ? null : !data ||
          (stockQuery.isPlaceholderData && data.items.length === 0) ? (
          <p className="px-5 py-8 type-body-sm text-ink-muted">Loading stock…</p>
        ) : (
          <div
            aria-busy={stockQuery.isPlaceholderData}
            className={cn("transition-opacity", stockQuery.isPlaceholderData && "opacity-60")}
          >
            {data.items.length > 0 ? (
              <StockRows items={data.items} />
            ) : data.totalItems > 0 ? (
              <EmptyState
                icon={<PackageIcon className="size-6" strokeWidth={2} />}
                title="Nothing on this page"
                action={
                  <Button variant="secondary" onClick={() => updateSearch({ page: 0 })}>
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
                onClear={() => updateSearch({ q: "", show: "all" })}
              />
            ) : show === "all" ? (
              <NoVariants />
            ) : (
              <EmptyState
                icon={<PackageIcon className="size-6" strokeWidth={2} />}
                title={show === "out" ? "Nothing is out of stock" : "Nothing is reserved"}
                action={
                  <Button variant="secondary" onClick={() => updateSearch({ show: "all" })}>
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
              totalPages={data.items.length > 0 ? data.totalPages : 0}
              onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            />
          </div>
        )}
      </Card>
    </div>
  );
}

function summary(totalItems: number, show: StockFilter, query: string): string {
  const variants = `${totalItems} ${totalItems === 1 ? "variant" : "variants"}`;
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

/** Archived variants come last from the API; they get their own section so nobody sells them. */
function StockRows({ items }: { items: StockItem[] }) {
  const active = items.filter((item) => item.isActive);
  const archived = items.filter((item) => !item.isActive);
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-2/5">Variant</TableHead>
              <TableHead className="text-right">On hand</TableHead>
              <TableHead className="text-right">Reserved</TableHead>
              <TableHead className="text-right">Available</TableHead>
              <TableHead className="pl-6">Last change</TableHead>
            </TableRow>
          </TableHeader>
          {active.length > 0 && (
            <TableBody>
              {active.map((item) => (
                <StockTableRow key={item.variantId} item={item} />
              ))}
            </TableBody>
          )}
          {archived.length > 0 && (
            <TableBody className="border-t border-line bg-surface-sunken">
              <TableRow className="hover:bg-transparent">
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
      className={cn("cursor-pointer", !item.isActive && "text-ink-muted")}
    >
      <TableCell className="py-3 whitespace-normal">
        <Link {...variantLink} className="block no-underline">
          <VariantName item={item} />
        </Link>
      </TableCell>
      <TableCell className="py-3 text-right tabular-nums">{item.onHand}</TableCell>
      <TableCell className="py-3 text-right tabular-nums">
        {item.reserved > 0 ? (
          <ReservedBadge quantity={item.reserved} />
        ) : (
          <span className="text-ink-muted">0</span>
        )}
      </TableCell>
      <TableCell className="py-3 text-right tabular-nums">
        <SaleState item={item} />
        {item.isActive && item.available > 0 && (
          <span className="font-semibold">{item.available}</span>
        )}
      </TableCell>
      <TableCell className="py-3 pl-6">
        {item.lastChange ? (
          <LastChange movement={item.lastChange} />
        ) : (
          <span className="text-ink-muted">None yet</span>
        )}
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="type-body-sm text-ink-muted tabular-nums">
            On hand <Figure item={item}>{item.onHand}</Figure>
            {item.isActive && (
              <>
                {" · "}Available <Figure item={item}>{item.available}</Figure>
              </>
            )}
          </p>
          {item.reserved > 0 && <ReservedBadge quantity={item.reserved} />}
        </div>
      </Link>
    </li>
  );
}

function ReservedBadge({ quantity }: { quantity: number }) {
  return (
    <Badge tone="brand" className="tabular-nums">
      {quantity} reserved
    </Badge>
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
      <div className="min-w-0">
        <p
          translate="no"
          className={cn("type-label", item.isActive ? "text-ink" : "text-ink-muted")}
        >
          {item.productName}
        </p>
        {item.variantLabel && <p className="type-caption text-ink-muted">{item.variantLabel}</p>}
      </div>
    </div>
  );
}

function Figure({ item, children }: { item: StockItem; children: number }) {
  return <span className={cn("font-semibold", item.isActive && "text-ink")}>{children}</span>;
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
      <p className="type-title text-balance text-ink">{title}</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">{children}</p>
      {action}
    </div>
  );
}
