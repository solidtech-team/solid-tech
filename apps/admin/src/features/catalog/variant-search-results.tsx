import { Button } from "@solid-tech/ui/components/button";
import { Price } from "@solid-tech/ui/components/price";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Link } from "@tanstack/react-router";
import { LockIcon, SearchIcon } from "lucide-react";
import type { MouseEvent } from "react";
import { ListSkeleton } from "@/components/list-skeleton";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { StockBadge } from "@/features/catalog/stock-badge";
import { formatCount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface VariantSearchRowItem {
  variantId: number;
  productId: number;
  productName: string;
  variantLabel?: string | null;
  price: string;
  avgCost?: string;
  availableStock: number;
  isActive?: boolean;
}

interface VariantSearchRows {
  items: VariantSearchRowItem[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
}

export function VariantSearchResults({
  isAdmin,
  queryText,
  page,
  shown,
  isStale,
  onClearSearch,
  onGoToFirstPage,
  onPageChange,
  onOpenProduct,
}: {
  isAdmin: boolean;
  queryText: string;
  page: number;
  shown: VariantSearchRows | undefined;
  /** `shown` is still the last search, while the new one loads. */
  isStale: boolean;
  onClearSearch: () => void;
  onGoToFirstPage: () => void;
  onPageChange: (nextPage: number) => void;
  onOpenProduct: (productId: number) => void;
}) {
  if (!shown || (isStale && shown.items.length === 0)) {
    return (
      <ListSkeleton
        label="Searching variants…"
        header={<VariantsTableHead isAdmin={isAdmin} />}
        columns={Array.from({ length: isAdmin ? 3 : 2 }, () => ({ numeric: true }))}
        photo={false}
      />
    );
  }

  const { items, totalItems } = shown;
  if (items.length === 0) {
    if (totalItems > 0) {
      return (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
          >
            <SearchIcon className="size-6" strokeWidth={2} />
          </span>
          <p className="type-section-title text-ink">Nothing on this page</p>
          <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
            {totalItems === 1
              ? "1 matching variant was found."
              : `${totalItems} matching variants were found.`}{" "}
            Go back to the first page to see {totalItems === 1 ? "it" : "them"}.
          </p>
          <Button type="button" variant="secondary" onClick={onGoToFirstPage} className="mt-2">
            Go to first page
          </Button>
        </div>
      );
    }

    return (
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span
          aria-hidden="true"
          className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
        >
          <SearchIcon className="size-6" strokeWidth={2} />
        </span>
        <p className="type-section-title text-ink">No matching variants</p>
        <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
          {isAdmin ? "No variants matched" : "No active variants matched"} &ldquo;{queryText}
          &rdquo;. Try part of the product name or an option like &ldquo;smallwolf black&rdquo;.
        </p>
        <Button type="button" variant="secondary" onClick={onClearSearch} className="mt-2">
          Clear search
        </Button>
      </div>
    );
  }

  return (
    <RefetchDim isStale={isStale}>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <VariantsTableHead isAdmin={isAdmin} />
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <VariantSearchTableRow
                key={item.variantId}
                item={item}
                isAdmin={isAdmin}
                onOpenProduct={onOpenProduct}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <ul className="divide-y divide-line md:hidden">
        {items.map((item) => (
          <VariantSearchStackedRow key={item.variantId} item={item} isAdmin={isAdmin} />
        ))}
      </ul>

      <Pager page={page} shown={shown} noun="variant" onPageChange={onPageChange} />
    </RefetchDim>
  );
}

function VariantsTableHead({ isAdmin }: { isAdmin: boolean }) {
  return (
    <TableRow>
      <TableHead className="w-2/5">Product and variant</TableHead>
      <TableHead numeric>Available</TableHead>
      {isAdmin && (
        <TableHead numeric>
          <span className="inline-flex items-center gap-1 align-bottom">
            <LockIcon className="size-4" strokeWidth={2} aria-hidden="true" />
            Avg. cost
          </span>
        </TableHead>
      )}
      <TableHead numeric>Price</TableHead>
    </TableRow>
  );
}

function VariantSearchTableRow({
  item,
  isAdmin,
  onOpenProduct,
}: {
  item: VariantSearchRowItem;
  isAdmin: boolean;
  onOpenProduct: (productId: number) => void;
}) {
  const isActive = item.isActive ?? true;

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if (!isAdmin) return;
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    onOpenProduct(item.productId);
  };

  return (
    <TableRow
      onClick={handleRowClick}
      className={cn(!isActive && "text-ink-muted", isAdmin && "cursor-pointer hover:bg-shelf")}
    >
      <TableCell className="min-w-60 whitespace-normal wrap-anywhere">
        {isAdmin ? (
          <Link
            to="/products/$id/edit"
            params={{ id: String(item.productId) }}
            title={item.productName}
            className="line-clamp-2 type-label text-inherit no-underline hover:text-primary"
          >
            {item.productName}
          </Link>
        ) : (
          <span title={item.productName} className="line-clamp-2 type-label">
            {item.productName}
          </span>
        )}
        <span className="block type-caption text-ink-muted">
          {item.variantLabel ?? "Default variant"}
        </span>
      </TableCell>
      <TableCell numeric>
        <span className="inline-flex items-center gap-3">
          <StockBadge isActive={isActive} quantity={item.availableStock} />
          {formatCount(item.availableStock)}
        </span>
      </TableCell>
      {isAdmin && (
        <TableCell numeric className="text-ink-muted">
          {item.avgCost != null ? formatUsd(item.avgCost) : "—"}
        </TableCell>
      )}
      <TableCell numeric>
        <Price size="table" amount={formatUsd(item.price)} />
      </TableCell>
    </TableRow>
  );
}

function VariantSearchStackedRow({
  item,
  isAdmin,
}: {
  item: VariantSearchRowItem;
  isAdmin: boolean;
}) {
  const isActive = item.isActive ?? true;
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 wrap-anywhere">
          <p title={item.productName} className="line-clamp-2 type-label">
            {item.productName}
          </p>
          <p className="type-caption text-ink-muted">{item.variantLabel ?? "Default variant"}</p>
        </div>
        <StockBadge isActive={isActive} quantity={item.availableStock} />
      </div>
      <p className="type-body-sm">
        <span className="text-ink-muted tabular-nums">
          Available {formatCount(item.availableStock)}
          {" · "}
        </span>
        <Price size="table" amount={formatUsd(item.price)} />
      </p>
      {isAdmin && item.avgCost != null && (
        <p className="flex items-center gap-1 type-body-sm text-ink-muted tabular-nums">
          <LockIcon className="size-4" strokeWidth={2} aria-hidden="true" />
          Avg. cost {formatUsd(item.avgCost)}
        </p>
      )}
    </>
  );
  const textColor = isActive ? "text-ink" : "text-ink-muted";

  if (isAdmin) {
    return (
      <li>
        <Link
          to="/products/$id/edit"
          params={{ id: String(item.productId) }}
          className={cn(
            "flex flex-col gap-2 p-4 no-underline transition-control hover:bg-shelf",
            textColor,
          )}
        >
          {content}
        </Link>
      </li>
    );
  }

  return <li className={cn("flex flex-col gap-2 p-4", textColor)}>{content}</li>;
}
