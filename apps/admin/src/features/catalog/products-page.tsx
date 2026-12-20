import {
  problemNotice,
  useListStaffCategories,
  useListStaffProducts,
  useSearchAdminVariants,
  useSearchStaffVariants,
  type ListStaffProductsSort,
  type ProductSummary,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { Input } from "@solid-tech/ui/components/input";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Select } from "@solid-tech/ui/components/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  PackageIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { AddAction } from "@/components/add-action";
import { ProductsHeader } from "@/features/catalog/products-header";
import { VariantSearchResults } from "@/features/catalog/variant-search-results";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

const SORT_LABELS: Record<ListStaffProductsSort, string> = {
  "name,asc": "Name (A–Z)",
  "name,desc": "Name (Z–A)",
  "createdAt,desc": "Newest first",
  "createdAt,asc": "Oldest first",
};

function stockBadge(stockOnHand: number): {
  tone: "success" | "warning" | "danger";
  label: string;
} {
  if (stockOnHand >= 6) return { tone: "success", label: "In stock" };
  if (stockOnHand > 0) return { tone: "warning", label: `${stockOnHand} left` };
  return { tone: "danger", label: "Out of stock" };
}

function formatWarranty(days: number): string {
  if (days === 0) return "No warranty";
  if (days === 1) return "1 day";
  return `${days} days`;
}

const SEARCH_DEBOUNCE_MS = 250;
const MAX_VARIANT_SEARCH_SIZE = 50;

export function ProductsPage({
  q = "",
  page,
  size,
  sort,
}: {
  q?: string;
  page: number;
  size: number;
  sort: ListStaffProductsSort;
}) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";
  const navigate = useNavigate({ from: "/products/" });

  const [searchDraft, setSearchDraft] = useState(q);
  const lastSentQuery = useRef(q.trim());
  useEffect(() => {
    if (q.trim() === lastSentQuery.current) return;
    lastSentQuery.current = q.trim();
    setSearchDraft(q);
  }, [q]);

  const trimmedQuery = q.trim();
  const isSearching = trimmedQuery.length > 0;

  const productsQuery = useListStaffProducts(
    { page, size, sort },
    { query: { enabled: !isSearching } },
  );
  const searchParams = { q: trimmedQuery, page, size: Math.min(size, MAX_VARIANT_SEARCH_SIZE) };
  const adminVariantSearchQuery = useSearchAdminVariants(searchParams, {
    query: { enabled: isSearching && isAdmin },
  });
  const staffVariantSearchQuery = useSearchStaffVariants(searchParams, {
    query: { enabled: isSearching && !isAdmin },
  });
  const variantSearchQuery = isAdmin ? adminVariantSearchQuery : staffVariantSearchQuery;
  const categoriesQuery = useListStaffCategories({
    query: { enabled: isAdmin },
  });

  const data = productsQuery.data;
  const items = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;
  const totalPages = data?.totalPages ?? 0;

  const searchData = variantSearchQuery.data;
  const searchItems = searchData?.items ?? [];
  const searchTotalItems = searchData?.totalItems ?? 0;
  const searchTotalPages = searchData?.totalPages ?? 0;

  const activeCategoriesCount = categoriesQuery.data
    ? categoriesQuery.data.filter((c) => c.isActive).length
    : undefined;

  const subtitle = isSearching
    ? variantSearchQuery.isSuccess
      ? `${searchTotalItems} matching ${searchTotalItems === 1 ? "variant" : "variants"} for "${trimmedQuery}".`
      : isAdmin
        ? `Searching variants for "${trimmedQuery}"…`
        : `Searching active variants for "${trimmedQuery}"…`
    : productsQuery.isSuccess
      ? `${totalItems} ${totalItems === 1 ? "product" : "products"} in the catalog.`
      : "Browse products, prices and live stock.";

  const updateSearch = (next: { q?: string; page?: number; sort?: ListStaffProductsSort }) => {
    if (next.q !== undefined) {
      lastSentQuery.current = next.q.trim();
    }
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

  useEffect(() => {
    const normalizedDraft = searchDraft.trim();
    if (normalizedDraft === trimmedQuery) {
      return;
    }
    const timer = window.setTimeout(() => {
      lastSentQuery.current = normalizedDraft;
      void navigate({
        search: (prev) => ({
          ...prev,
          q: normalizedDraft.length > 0 ? normalizedDraft : undefined,
          page: 0,
        }),
        replace: true,
      });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [navigate, searchDraft, trimmedQuery]);

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateSearch({ q: searchDraft, page: 0 });
  };

  const handleClearSearch = () => {
    setSearchDraft("");
    updateSearch({ q: "", page: 0 });
  };

  const activeError = isSearching
    ? variantSearchQuery.isError
      ? variantSearchQuery.error
      : null
    : productsQuery.isError
      ? productsQuery.error
      : null;

  const toolbarSummary = isSearching
    ? variantSearchQuery.isSuccess
      ? searchTotalItems === 0
        ? "No matching variants"
        : `Showing ${searchItems.length} of ${searchTotalItems} variants`
      : "Searching variants…"
    : productsQuery.isSuccess
      ? totalItems === 0
        ? "No products yet"
        : `Showing ${items.length} of ${totalItems}`
      : "Loading products…";

  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <ProductsHeader
        subtitle={subtitle}
        productsCount={productsQuery.isSuccess ? totalItems : undefined}
        categoriesCount={activeCategoriesCount}
        actions={isAdmin ? <AddAction label="New product" to="/products/new" /> : undefined}
      />

      <Card className="overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-line px-5 py-3 md:flex-row md:items-center md:justify-between">
          <form role="search" onSubmit={handleSearchSubmit} className="relative w-full md:max-w-md">
            <SearchIcon
              aria-hidden="true"
              strokeWidth={2}
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-muted"
            />
            <Input
              type="search"
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape" && searchDraft.length > 0) {
                  event.preventDefault();
                  handleClearSearch();
                }
              }}
              maxLength={100}
              aria-label="Search products and variants"
              placeholder='Search by name or variant, e.g. "smallwolf black"'
              className="pr-10 pl-10"
            />
            {searchDraft.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Clear search"
                onClick={handleClearSearch}
                className="absolute top-1/2 right-1 -translate-y-1/2 text-ink-muted hover:text-ink"
              >
                <XIcon strokeWidth={2} aria-hidden="true" />
              </Button>
            )}
          </form>

          <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
            <p className="type-body-sm text-ink-muted tabular-nums">{toolbarSummary}</p>
            {!isSearching && (
              <div className="flex items-center gap-2">
                <label htmlFor="products-sort" className="type-caption text-ink-muted">
                  Sort
                </label>
                <Select
                  id="products-sort"
                  value={sort}
                  onChange={(event) =>
                    updateSearch({
                      page: 0,
                      sort: event.target.value as ListStaffProductsSort,
                    })
                  }
                  className="h-control-sm w-44 type-body-sm"
                >
                  {(Object.keys(SORT_LABELS) as ListStaffProductsSort[]).map((option) => (
                    <option key={option} value={option}>
                      {SORT_LABELS[option]}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>
        </div>

        {activeError ? (
          <div className="p-5">
            <ProductsError
              error={activeError}
              onRetry={() =>
                void (isSearching ? variantSearchQuery.refetch() : productsQuery.refetch())
              }
            />
          </div>
        ) : isSearching ? (
          <VariantSearchResults
            items={searchItems}
            isAdmin={isAdmin}
            queryText={trimmedQuery}
            page={page}
            totalItems={searchTotalItems}
            totalPages={searchTotalPages}
            isPending={variantSearchQuery.isPending}
            onClearSearch={handleClearSearch}
            onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            onOpenProduct={(productId) =>
              void navigate({ to: "/products/$id/edit", params: { id: String(productId) } })
            }
          />
        ) : productsQuery.isPending ? (
          <div className="px-5 py-8 type-body-sm text-ink-muted">Loading products…</div>
        ) : items.length === 0 ? (
          totalItems > 0 ? (
            <EmptyProductsPage
              totalItems={totalItems}
              onGoToFirstPage={() => updateSearch({ page: 0 })}
            />
          ) : (
            <EmptyProducts isAdmin={isAdmin} />
          )
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead className="text-right">Warranty</TableHead>
                    <TableHead className="text-right">Delivery fee</TableHead>
                    {isAdmin && (
                      <TableHead className="text-right">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((product) => (
                    <ProductTableRow
                      key={product.id}
                      product={product}
                      isAdmin={isAdmin}
                      onOpenProduct={(id) =>
                        void navigate({ to: "/products/$id/edit", params: { id: String(id) } })
                      }
                    />
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {items.map((product) => (
                <ProductStackedRow key={product.id} product={product} isAdmin={isAdmin} />
              ))}
            </ul>

            {totalPages > 1 && (
              <CardFooter className="flex flex-wrap items-center justify-between gap-3">
                <p className="type-body-sm text-ink-muted tabular-nums">
                  Page {page + 1} of {totalPages}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page <= 0}
                    onClick={() => updateSearch({ page: Math.max(0, page - 1) })}
                  >
                    <ChevronLeftIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
                    Previous
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={page + 1 >= totalPages}
                    onClick={() => updateSearch({ page: page + 1 })}
                  >
                    Next
                    <ChevronRightIcon strokeWidth={2} aria-hidden="true" data-icon="inline-end" />
                  </Button>
                </div>
              </CardFooter>
            )}
          </>
        )}
      </Card>
    </div>
  );
}

function ProductTableRow({
  product,
  isAdmin,
  onOpenProduct,
}: {
  product: ProductSummary;
  isAdmin: boolean;
  onOpenProduct: (id: number) => void;
}) {
  const badge = stockBadge(product.totalStockOnHand);

  const handleRowClick = (event: MouseEvent<HTMLTableRowElement>) => {
    if (!isAdmin) return;
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    onOpenProduct(product.id);
  };

  return (
    <TableRow
      onClick={handleRowClick}
      className={cn(
        !product.isActive && "text-ink-muted",
        isAdmin && "cursor-pointer transition-control hover:bg-shelf",
      )}
    >
      <TableCell className="py-3">
        <div className="flex items-center gap-3">
          <PhotoTile src={product.thumbnailUrl} className="size-10 rounded-sm" />
          <div className="min-w-0">
            {isAdmin ? (
              <Link
                to="/products/$id/edit"
                params={{ id: String(product.id) }}
                className="block type-label text-ink no-underline hover:text-primary"
              >
                {product.name}
              </Link>
            ) : (
              <span className="block type-label text-ink">{product.name}</span>
            )}
            <span className="block type-caption text-ink-muted tabular-nums">
              /p/{product.slug}
              {product.variantCount > 1 ? ` · ${product.variantCount} variants` : ""}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell className="py-3 type-body-sm text-ink">{product.categoryName}</TableCell>
      <TableCell className="py-3 text-right type-price text-ink tabular-nums">
        {product.variantCount > 1 ? (
          <>
            <span className="type-caption font-normal text-ink-muted">From </span>$
            {product.defaultPrice}
          </>
        ) : (
          `$${product.defaultPrice}`
        )}
      </TableCell>
      <TableCell className="py-3">
        <div className="flex items-center gap-2">
          <Badge tone={badge.tone}>{badge.label}</Badge>
          <span className="type-caption text-ink-muted tabular-nums">
            {product.totalStockOnHand} on hand
          </span>
        </div>
      </TableCell>
      <TableCell className="py-3 text-right type-body-sm text-ink-muted tabular-nums">
        {formatWarranty(product.warrantyDays)}
      </TableCell>
      <TableCell className="py-3 text-right type-body-sm text-ink-muted tabular-nums">
        {product.flatDeliveryFee != null ? `$${product.flatDeliveryFee}` : "By method"}
      </TableCell>
      {isAdmin && (
        <TableCell className="py-3 text-right">
          <Link
            to="/products/$id/edit"
            params={{ id: String(product.id) }}
            aria-label={`Edit ${product.name}`}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            Edit
          </Link>
        </TableCell>
      )}
    </TableRow>
  );
}

function ProductStackedRow({ product, isAdmin }: { product: ProductSummary; isAdmin: boolean }) {
  const badge = stockBadge(product.totalStockOnHand);
  const content = (
    <>
      <div className="flex items-start gap-3">
        <PhotoTile src={product.thumbnailUrl} className="size-10 rounded-sm" />
        <div className="min-w-0 flex-1">
          <p className="type-label text-ink">{product.name}</p>
          <p className="type-caption text-ink-muted tabular-nums">
            {product.categoryName} · /p/{product.slug}
            {product.variantCount > 1 ? ` · ${product.variantCount} variants` : ""}
          </p>
        </div>
        <Badge tone={badge.tone}>{badge.label}</Badge>
      </div>
      <p className="type-body-sm text-ink-muted tabular-nums">
        {product.variantCount > 1 ? "From " : "Price "}
        <span className="font-semibold text-ink">${product.defaultPrice}</span> · On hand{" "}
        {product.totalStockOnHand} · {formatWarranty(product.warrantyDays)}
        {product.flatDeliveryFee != null ? ` · Delivery $${product.flatDeliveryFee}` : ""}
      </p>
    </>
  );

  if (isAdmin) {
    return (
      <li>
        <Link
          to="/products/$id/edit"
          params={{ id: String(product.id) }}
          className="flex flex-col gap-2 p-4 no-underline transition-control hover:bg-shelf"
        >
          {content}
        </Link>
      </li>
    );
  }

  return <li className="flex flex-col gap-2 p-4">{content}</li>;
}

function EmptyProductsPage({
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
        <PackageIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-title text-ink">Nothing on this page</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        There {totalItems === 1 ? "is 1 product" : `are ${totalItems} products`} in the catalog. Go
        back to the first page to see {totalItems === 1 ? "it" : "them"}.
      </p>
      <Button type="button" variant="secondary" onClick={onGoToFirstPage} className="mt-2">
        Go to first page
      </Button>
    </div>
  );
}

function EmptyProducts({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <PackageIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-title text-ink">No products yet</p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {isAdmin
          ? "Add your first product so it can be stocked and sold."
          : "Products added by an admin appear here."}
      </p>
      {isAdmin && (
        <Link to="/products/new" className={cn(buttonVariants({ variant: "secondary" }), "mt-2")}>
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          New product
        </Link>
      )}
    </div>
  );
}

function ProductsError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const notice = problemNotice(error);
  return (
    <Callout tone={noticeTone(notice.kind)}>
      <NoticeIcon kind={notice.kind} strokeWidth={2} />
      <CalloutTitle>{notice.title}</CalloutTitle>
      <CalloutDescription>{notice.description}</CalloutDescription>
      <CalloutActions>
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </CalloutActions>
    </Callout>
  );
}
