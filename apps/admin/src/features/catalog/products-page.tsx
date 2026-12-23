import {
  useListStaffCategories,
  useListStaffProducts,
  useSearchAdminVariants,
  useSearchStaffVariants,
  type ListStaffProductsSort,
  type ListStaffProductsStatus,
  type ProductSummary,
} from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { Card } from "@solid-tech/ui/components/card";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Price } from "@solid-tech/ui/components/price";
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
import { PackageIcon, PlusIcon } from "lucide-react";
import { useRef } from "react";
import { AddAction } from "@/components/add-action";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { SearchBox } from "@/components/search-box";
import { ProductsHeader } from "@/features/catalog/products-header";
import { StockBadge } from "@/features/catalog/stock-badge";
import { VariantSearchResults } from "@/features/catalog/variant-search-results";
import { formatCount, formatUsd } from "@/lib/format";
import { openOnRowClick } from "@/lib/row-click";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

const SORT_LABELS: Record<ListStaffProductsSort, string> = {
  "name,asc": "Name (A–Z)",
  "name,desc": "Name (Z–A)",
  "createdAt,desc": "Newest first",
  "createdAt,asc": "Oldest first",
};

function formatWarranty(days: number): string {
  if (days === 0) return "No warranty";
  if (days === 1) return "1 day";
  return `${days} days`;
}

const MAX_VARIANT_SEARCH_SIZE = 50;

export function ProductsPage({
  q = "",
  page,
  size,
  sort,
  status = "active",
}: {
  q?: string;
  page: number;
  size: number;
  sort: ListStaffProductsSort;
  status?: ListStaffProductsStatus;
}) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";
  const navigate = useNavigate({ from: "/products/" });

  const trimmedQuery = q.trim();
  const isSearching = trimmedQuery.length > 0;
  const effectiveStatus: ListStaffProductsStatus = isAdmin ? status : "active";

  const productsQuery = useListStaffProducts(
    { page, size, sort, status: effectiveStatus },
    { query: { enabled: !isSearching, placeholderData: keepPreviousData } },
  );
  const searchParams = { q: trimmedQuery, page, size: Math.min(size, MAX_VARIANT_SEARCH_SIZE) };
  const adminVariantSearchQuery = useSearchAdminVariants(searchParams, {
    query: { enabled: isSearching && isAdmin, placeholderData: keepPreviousData },
  });
  const staffVariantSearchQuery = useSearchStaffVariants(searchParams, {
    query: { enabled: isSearching && !isAdmin, placeholderData: keepPreviousData },
  });
  const variantSearchQuery = isAdmin ? adminVariantSearchQuery : staffVariantSearchQuery;
  const categoriesQuery = useListStaffCategories({
    query: { enabled: isAdmin },
  });

  const data = productsQuery.data;
  const items = data?.items ?? [];
  const totalItems = data?.totalItems ?? 0;

  const activeCategoriesCount = categoriesQuery.data
    ? categoriesQuery.data.filter((c) => c.isActive).length
    : undefined;

  const updateSearch = (next: {
    q?: string;
    page?: number;
    sort?: ListStaffProductsSort;
    status?: "archived" | undefined;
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

  // An empty state's button goes away once it's pressed, so the focus moves to the page's title.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const leaveEmptyState = (next: { q?: string; page: number }) => {
    updateSearch(next);
    titleRef.current?.focus();
  };

  const activeQuery = isSearching ? variantSearchQuery : productsQuery;

  return (
    <div className="flex flex-col gap-4">
      <ProductsHeader
        titleRef={titleRef}
        productsCount={effectiveStatus === "active" && data ? totalItems : undefined}
        categoriesCount={activeCategoriesCount}
        actions={isAdmin ? <AddAction label="New product" to="/products/new" /> : undefined}
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3 md:px-5 lg:flex-row lg:items-center lg:justify-between">
          <SearchBox
            value={q}
            onSearch={(next) => updateSearch({ q: next, page: 0 })}
            label="Search products and variants"
            placeholder='Search by name or variant, e.g. "smallwolf black"'
          />

          {!isSearching && (
            <div className="-m-1 flex items-center gap-3 overflow-x-auto p-1 lg:flex-1">
              {isAdmin && (
                <ChipGroup
                  aria-label="Show"
                  className="shrink-0"
                  value={effectiveStatus}
                  onValueChange={(next) =>
                    updateSearch({
                      page: 0,
                      status: next === "archived" ? "archived" : undefined,
                    })
                  }
                >
                  <Chip value="active">Active</Chip>
                  <Chip value="archived">Archived</Chip>
                </ChipGroup>
              )}
              <div className="ms-auto flex shrink-0 items-center gap-2">
                <label htmlFor="products-sort" className="type-caption text-ink-muted">
                  Sort
                </label>
                <div className="w-44">
                  <Select
                    id="products-sort"
                    value={sort}
                    onChange={(event) =>
                      updateSearch({
                        page: 0,
                        sort: event.target.value as ListStaffProductsSort,
                      })
                    }
                    className="h-control-sm type-body-sm"
                  >
                    {(Object.keys(SORT_LABELS) as ListStaffProductsSort[]).map((option) => (
                      <option key={option} value={option}>
                        {SORT_LABELS[option]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          )}
        </div>

        {activeQuery.isError && (
          <LoadError
            error={activeQuery.error}
            isStale={activeQuery.data !== undefined}
            isRetrying={activeQuery.isFetching}
            onRetry={() => void activeQuery.refetch()}
          />
        )}
        {activeQuery.isError && !activeQuery.data ? null : isSearching ? (
          <VariantSearchResults
            isAdmin={isAdmin}
            queryText={trimmedQuery}
            page={page}
            shown={variantSearchQuery.data}
            isStale={variantSearchQuery.isPlaceholderData}
            onClearSearch={() => leaveEmptyState({ q: "", page: 0 })}
            onGoToFirstPage={() => leaveEmptyState({ page: 0 })}
            onPageChange={(nextPage) => updateSearch({ page: nextPage })}
            onOpenProduct={(productId) =>
              void navigate({ to: "/products/$id/edit", params: { id: String(productId) } })
            }
          />
        ) : productsQuery.isPending ? (
          <ListSkeleton
            label="Loading products…"
            header={<ProductsTableHead />}
            columns={SKELETON_COLUMNS}
          />
        ) : items.length === 0 ? (
          totalItems > 0 ? (
            <EmptyProductsPage
              totalItems={totalItems}
              onGoToFirstPage={() => leaveEmptyState({ page: 0 })}
            />
          ) : (
            <EmptyProducts isAdmin={isAdmin} status={effectiveStatus} />
          )
        ) : (
          <RefetchDim isStale={productsQuery.isPlaceholderData}>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <ProductsTableHead />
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

            {data && (
              <Pager
                page={page}
                shown={data}
                noun="product"
                onPageChange={(nextPage) => updateSearch({ page: nextPage })}
              />
            )}
          </RefetchDim>
        )}
      </Card>
    </div>
  );
}

// Text first, numbers last (DESIGN.md "Keeping things apart"). Warranty and the delivery fee are
// on the product's page, so they drop out below xl.
const FROM_XL = "hidden xl:table-cell";
const SKELETON_COLUMNS = [
  {},
  { className: FROM_XL },
  { className: FROM_XL },
  { numeric: true },
  { numeric: true },
];

function ProductsTableHead() {
  return (
    <TableRow>
      <TableHead className="w-2/5">Product</TableHead>
      <TableHead>Category</TableHead>
      <TableHead className={FROM_XL}>Warranty</TableHead>
      <TableHead className={FROM_XL}>Delivery fee</TableHead>
      <TableHead numeric>On hand</TableHead>
      <TableHead numeric>Price</TableHead>
    </TableRow>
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
  return (
    <TableRow
      onClick={isAdmin ? openOnRowClick(() => onOpenProduct(product.id)) : undefined}
      className={cn(
        !product.isActive && "text-ink-muted",
        isAdmin && "cursor-pointer hover:bg-shelf",
      )}
    >
      <TableCell className="min-w-60 whitespace-normal wrap-anywhere">
        <div className="flex items-center gap-3">
          <PhotoTile src={product.thumbnailUrl} className="size-10 rounded-sm" />
          <div className="min-w-0">
            {isAdmin ? (
              <Link
                to="/products/$id/edit"
                params={{ id: String(product.id) }}
                title={product.name}
                className="line-clamp-2 type-label text-inherit no-underline hover:text-primary"
              >
                {product.name}
              </Link>
            ) : (
              <span title={product.name} className="line-clamp-2 type-label">
                {product.name}
              </span>
            )}
            {product.variantCount > 1 && (
              <span className="block type-caption text-ink-muted">
                {product.variantCount} variants
              </span>
            )}
          </div>
        </div>
      </TableCell>
      <TableCell className="min-w-40 whitespace-normal wrap-anywhere">
        {product.categoryName}
      </TableCell>
      <TableCell className={cn(FROM_XL, "text-ink-muted")}>
        {formatWarranty(product.warrantyDays)}
      </TableCell>
      <TableCell className={cn(FROM_XL, "text-ink-muted")}>
        {product.flatDeliveryFee != null
          ? `${formatUsd(product.flatDeliveryFee)} flat`
          : "By method"}
      </TableCell>
      <TableCell numeric>
        <span className="inline-flex items-center gap-3">
          <StockBadge isActive={product.isActive} quantity={product.totalStockOnHand} />
          {formatCount(product.totalStockOnHand)}
        </span>
      </TableCell>
      <TableCell numeric>
        <ProductPrice product={product} />
      </TableCell>
    </TableRow>
  );
}

function ProductPrice({ product }: { product: ProductSummary }) {
  return (
    <Price size="table" amount={formatUsd(product.defaultPrice)} from={product.pricesDiffer} />
  );
}

function ProductStackedRow({ product, isAdmin }: { product: ProductSummary; isAdmin: boolean }) {
  const content = (
    <>
      <div className="flex items-start gap-3">
        <PhotoTile src={product.thumbnailUrl} className="size-10 rounded-sm" />
        <p title={product.name} className="line-clamp-2 min-w-0 flex-1 type-label wrap-anywhere">
          {product.name}
        </p>
        <StockBadge isActive={product.isActive} quantity={product.totalStockOnHand} />
      </div>
      <p className="type-body-sm">
        <ProductPrice product={product} />
        <span className="text-ink-muted tabular-nums">
          {" · "}On hand {formatCount(product.totalStockOnHand)}
        </span>
      </p>
    </>
  );

  if (isAdmin) {
    return (
      <li className={product.isActive ? "text-ink" : "text-ink-muted"}>
        <Link
          to="/products/$id/edit"
          params={{ id: String(product.id) }}
          className="flex flex-col gap-2 p-4 text-inherit no-underline hover:bg-shelf"
        >
          {content}
        </Link>
      </li>
    );
  }

  return (
    <li className={cn("flex flex-col gap-2 p-4", product.isActive ? "text-ink" : "text-ink-muted")}>
      {content}
    </li>
  );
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
      <p className="type-section-title text-ink">Nothing on this page</p>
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

function EmptyProducts({ isAdmin, status }: { isAdmin: boolean; status: ListStaffProductsStatus }) {
  if (status === "archived") {
    return (
      <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <span
          aria-hidden="true"
          className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
        >
          <PackageIcon className="size-6" strokeWidth={2} />
        </span>
        <p className="type-section-title text-ink">No archived products</p>
        <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
          Products you archive disappear from the website and POS, and stay here.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <PackageIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-ink">No products yet</p>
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
