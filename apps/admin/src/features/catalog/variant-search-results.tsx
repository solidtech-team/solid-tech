import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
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
import { Pager } from "@/components/pager";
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

function availableStockBadge(availableStock: number): {
  tone: "success" | "warning" | "danger";
  label: string;
} {
  if (availableStock >= 6) return { tone: "success", label: "In stock" };
  if (availableStock > 0) return { tone: "warning", label: `${availableStock} left` };
  return { tone: "danger", label: "Out of stock" };
}

export function VariantSearchResults({
  isAdmin,
  queryText,
  page,
  shown,
  isPending,
  onClearSearch,
  onPageChange,
  onOpenProduct,
}: {
  isAdmin: boolean;
  queryText: string;
  page: number;
  shown: VariantSearchRows | undefined;
  isPending: boolean;
  onClearSearch: () => void;
  onPageChange: (nextPage: number) => void;
  onOpenProduct: (productId: number) => void;
}) {
  if (isPending || !shown) {
    return <div className="px-5 py-8 type-body-sm text-ink-muted">Searching variants…</div>;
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
          <Button
            type="button"
            variant="secondary"
            onClick={() => onPageChange(0)}
            className="mt-2"
          >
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
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Product / Variant</TableHead>
              <TableHead className="text-right">Price</TableHead>
              {isAdmin && (
                <TableHead className="text-right">
                  <span className="inline-flex items-center justify-end gap-1">
                    <LockIcon className="size-4" strokeWidth={1.5} aria-hidden="true" />
                    Avg. cost
                  </span>
                </TableHead>
              )}
              <TableHead>Available</TableHead>
              {isAdmin && (
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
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
    </>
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
  const badge = availableStockBadge(item.availableStock);
  const fullName = item.variantLabel
    ? `${item.productName} / ${item.variantLabel}`
    : item.productName;

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if (!isAdmin) return;
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    onOpenProduct(item.productId);
  };

  return (
    <TableRow
      onClick={handleRowClick}
      className={cn(
        !isActive && "text-ink-muted",
        isAdmin && "cursor-pointer transition-control hover:bg-shelf",
      )}
    >
      <TableCell className="py-3 whitespace-normal wrap-anywhere">
        <div className="min-w-0">
          {isAdmin ? (
            <Link
              to="/products/$id/edit"
              params={{ id: String(item.productId) }}
              className={cn(
                "block type-label no-underline hover:text-primary",
                isActive ? "text-ink" : "text-ink-muted",
              )}
            >
              {item.productName}
            </Link>
          ) : (
            <span className={cn("block type-label", isActive ? "text-ink" : "text-ink-muted")}>
              {item.productName}
            </span>
          )}
          <span className="block type-caption text-ink-muted">
            {item.variantLabel ?? "Default variant"}
          </span>
        </div>
      </TableCell>
      <TableCell
        className={cn(
          "py-3 text-right type-price tabular-nums",
          isActive ? "text-ink" : "text-ink-muted",
        )}
      >
        ${item.price}
      </TableCell>
      {isAdmin && (
        <TableCell className="py-3 text-right type-body-sm text-ink-muted tabular-nums">
          {item.avgCost != null ? `$${item.avgCost}` : "—"}
        </TableCell>
      )}
      <TableCell className="py-3">
        <div className="flex items-center gap-2">
          {isActive ? (
            <Badge tone={badge.tone}>{badge.label}</Badge>
          ) : (
            <Badge tone="neutral">Archived</Badge>
          )}
          <span className="type-caption text-ink-muted tabular-nums">
            {item.availableStock} available
          </span>
        </div>
      </TableCell>
      {isAdmin && (
        <TableCell className="py-3 text-right">
          <Link
            to="/products/$id/edit"
            params={{ id: String(item.productId) }}
            aria-label={`Edit ${fullName}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Edit
          </Link>
        </TableCell>
      )}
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
  const badge = availableStockBadge(item.availableStock);
  const content = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("type-label", isActive ? "text-ink" : "text-ink-muted")}>
            {item.productName}
          </p>
          <p className="type-caption text-ink-muted">{item.variantLabel ?? "Default variant"}</p>
        </div>
        {isActive ? (
          <Badge tone={badge.tone}>{badge.label}</Badge>
        ) : (
          <Badge tone="neutral">Archived</Badge>
        )}
      </div>
      <p className="type-body-sm text-ink-muted tabular-nums">
        Price{" "}
        <span className={cn("font-semibold", isActive ? "text-ink" : "text-ink-muted")}>
          ${item.price}
        </span>
        {isAdmin && item.avgCost != null ? ` · Avg. cost $${item.avgCost}` : ""}
        {" · "}Available {item.availableStock}
      </p>
    </>
  );

  if (isAdmin) {
    return (
      <li>
        <Link
          to="/products/$id/edit"
          params={{ id: String(item.productId) }}
          className="flex flex-col gap-2 p-4 no-underline transition-control hover:bg-shelf"
        >
          {content}
        </Link>
      </li>
    );
  }

  return <li className="flex flex-col gap-2 p-4">{content}</li>;
}
