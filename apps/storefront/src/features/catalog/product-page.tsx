import {
  ApiError,
  problemNotice,
  useGetPublicProduct,
  type PublicProductDetail,
} from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Price } from "@solid-tech/ui/components/price";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import {
  CheckIcon,
  ChevronLeftIcon,
  ShieldCheckIcon,
  ShoppingBagIcon,
  TruckIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ProductGallery } from "@/features/catalog/product-gallery";
import { VariantPicker } from "@/features/catalog/variant-picker";
import {
  formatVariantLabel,
  pickInitialVariant,
  resolveVariantForPick,
  selectionFromVariant,
  type SelectedOptionValues,
} from "@/features/catalog/variant-selection";
import { formatProductStockLine, formatUsd, formatWarranty } from "@/lib/format";

const ADDED_FEEDBACK_MS = 2000;

const STOCK_TONE_CLASS = {
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
} as const;

export interface ProductCartResult {
  added: boolean;
  reason?: "out_of_stock" | "stock_limit";
  quantityInCart: number;
}

export function ProductPage({
  slug,
  onAddToCart,
  getCartQuantity,
}: {
  slug: string;
  onAddToCart: (variantId: number, maxAvailable: number) => ProductCartResult;
  getCartQuantity: (variantId: number) => number;
}) {
  const query = useGetPublicProduct(slug, {
    query: {
      retry: (failureCount, error) => {
        if (error instanceof ApiError && error.status === 404) return false;
        return failureCount < 1;
      },
    },
  });

  if (query.isPending) {
    return <ProductPageSkeleton />;
  }

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return <ProductNotFound />;
    }
    const notice = problemNotice(query.error);
    return (
      <div className="mx-auto max-w-page-max px-4 py-8 md:px-8">
        <Callout tone={noticeTone(notice.kind)}>
          <NoticeIcon kind={notice.kind} />
          <CalloutTitle>{notice.title}</CalloutTitle>
          <CalloutDescription>{notice.description}</CalloutDescription>
          <CalloutActions>
            <Button size="sm" variant="secondary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </CalloutActions>
        </Callout>
      </div>
    );
  }

  return (
    <ProductDetailContent
      key={query.data.id}
      product={query.data}
      onAddToCart={onAddToCart}
      getCartQuantity={getCartQuantity}
    />
  );
}

function ProductDetailContent({
  product,
  onAddToCart,
  getCartQuantity,
}: {
  product: PublicProductDetail;
  onAddToCart: (variantId: number, maxAvailable: number) => ProductCartResult;
  getCartQuantity: (variantId: number) => number;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<number | null>(
    () => pickInitialVariant(product.variants)?.id ?? null,
  );
  const [addedVariantId, setAddedVariantId] = useState<number | null>(null);
  const addedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
    };
  }, []);

  const activeVariant =
    product.variants.find((variant) => variant.id === selectedVariantId) ??
    pickInitialVariant(product.variants);
  const selectedValues: SelectedOptionValues = selectionFromVariant(activeVariant);
  const availableStock = activeVariant?.availableStock ?? 0;
  const isOutOfStock = !activeVariant || availableStock <= 0;
  const quantityInCart = activeVariant ? getCartQuantity(activeVariant.id) : 0;
  const atStockLimit = !isOutOfStock && quantityInCart >= availableStock;
  const variantLabel = formatVariantLabel(activeVariant);
  const pickerVariantLabel = product.variants.length > 1 ? variantLabel : null;
  const stock = formatProductStockLine(availableStock, pickerVariantLabel);
  const isJustAdded = activeVariant != null && addedVariantId === activeVariant.id;

  function clearAddedFeedback() {
    if (addedTimerRef.current) {
      clearTimeout(addedTimerRef.current);
      addedTimerRef.current = null;
    }
    setAddedVariantId(null);
  }

  function handleSelectOptionValue(optionId: number, optionValueId: number) {
    const nextVariant = resolveVariantForPick(
      product.variants,
      selectedValues,
      optionId,
      optionValueId,
    );
    if (nextVariant) {
      clearAddedFeedback();
      setSelectedVariantId(nextVariant.id);
    }
  }

  function handleAddToCart() {
    if (!activeVariant || isOutOfStock || atStockLimit) return;
    const result = onAddToCart(activeVariant.id, activeVariant.availableStock);
    if (result.added) {
      if (addedTimerRef.current) clearTimeout(addedTimerRef.current);
      setAddedVariantId(activeVariant.id);
      addedTimerRef.current = setTimeout(() => {
        setAddedVariantId(null);
        addedTimerRef.current = null;
      }, ADDED_FEEDBACK_MS);
    }
  }

  const buttonDisabled = isOutOfStock || (atStockLimit && !isJustAdded);
  const buttonContent = isJustAdded ? (
    <>
      <CheckIcon aria-hidden="true" data-slot="added-check" />
      <span>Added</span>
    </>
  ) : isOutOfStock ? (
    <span>Out of stock</span>
  ) : atStockLimit ? (
    <span>All available in cart</span>
  ) : (
    <>
      <ShoppingBagIcon aria-hidden="true" />
      <span>Add to cart</span>
    </>
  );

  return (
    <div className="mx-auto max-w-page-max max-md:pb-tabbar md:px-8 md:py-6">
      <div className="flex flex-col gap-6 md:gap-8 lg:flex-row lg:items-start lg:gap-12 2xl:gap-16">
        <ProductGallery
          key={product.id}
          productName={product.name}
          photos={product.photos}
          thumbnailPhotoId={product.thumbnailPhotoId}
        />

        <div className="product-details-col flex flex-col gap-6 px-4 md:px-0">
          <div className="flex flex-col gap-2">
            <nav aria-label="Breadcrumb">
              <Link
                to="/c/$categorySlug"
                params={{ categorySlug: product.category.slug }}
                className="inline-flex min-h-tap-target items-center gap-1 type-label text-primary hover:underline"
              >
                <ChevronLeftIcon aria-hidden="true" className="size-4" />
                {product.category.name}
              </Link>
            </nav>

            <h1 className="type-headline text-ink">{product.name}</h1>

            {activeVariant ? (
              <div aria-live="polite">
                <span data-testid="variant-price" className="text-ink">
                  <Price size="large" amount={formatUsd(activeVariant.price)} />
                </span>
              </div>
            ) : null}
          </div>

          <VariantPicker
            options={product.options}
            variants={product.variants}
            selectedValues={selectedValues}
            onSelectValue={handleSelectOptionValue}
          />

          <div className="hidden flex-col gap-3 md:flex">
            <p
              data-testid="variant-stock"
              aria-live="polite"
              className={`inline-flex items-center gap-2 type-label ${STOCK_TONE_CLASS[stock.tone]}`}
            >
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
              <span>{stock.label}</span>
            </p>

            <Button
              type="button"
              size="lg"
              variant="primary"
              disabled={buttonDisabled}
              onClick={handleAddToCart}
              className="w-full active:not-disabled:scale-98"
            >
              {buttonContent}
            </Button>

            {isOutOfStock ? (
              <p className="type-body-sm text-ink-muted">
                Message us and we&apos;ll tell you when it&apos;s back.
              </p>
            ) : quantityInCart > 0 ? (
              <p className="type-body-sm text-ink-muted tabular-nums">
                {quantityInCart} in your cart
              </p>
            ) : null}
          </div>

          {isOutOfStock ? (
            <p className="type-body-sm text-ink-muted md:hidden">
              Message us and we&apos;ll tell you when it&apos;s back.
            </p>
          ) : null}

          <section aria-label="Product details" className="flex flex-col gap-6 max-md:pb-6">
            <ul className="divide-y divide-line border-y border-line">
              <li className="flex items-start gap-3 py-3 type-body-sm text-ink">
                <ShieldCheckIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
                <span>{formatWarranty(product.warrantyDays)}</span>
              </li>

              <li className="flex items-start gap-3 py-3 type-body-sm text-ink">
                <TruckIcon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
                <span>
                  {product.flatDeliveryFee
                    ? `Flat delivery fee ${formatUsd(product.flatDeliveryFee)} anywhere`
                    : "Delivery in Phnom Penh and provinces, or pick up"}
                </span>
              </li>
            </ul>

            {product.description ? (
              <div className="flex flex-col gap-2">
                <h2 className="type-title text-ink">About it</h2>
                <p className="max-w-prose type-body whitespace-pre-line text-ink-muted">
                  {product.description}
                </p>
              </div>
            ) : null}
          </section>
        </div>
      </div>

      {/* Pinned bottom action bar on phones (DESIGN.md "Storefront > Product page"). */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface-raised px-4 pt-3 pb-safe shadow-sheet md:hidden">
        <div className="flex items-center gap-4 pb-3">
          {activeVariant ? (
            <div className="flex flex-col gap-1" aria-live="polite">
              <Price size="card" amount={formatUsd(activeVariant.price)} className="text-ink" />
              <span
                data-testid="phone-variant-stock"
                className={`inline-flex items-center gap-1 type-caption ${STOCK_TONE_CLASS[stock.tone]}`}
              >
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                <span>{stock.shortLabel}</span>
              </span>
            </div>
          ) : (
            <span
              data-testid="phone-variant-stock"
              className="inline-flex items-center gap-1 type-caption text-danger"
            >
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
              <span>Out of stock</span>
            </span>
          )}
          <Button
            type="button"
            size="lg"
            variant="primary"
            disabled={buttonDisabled}
            onClick={handleAddToCart}
            className="flex-1 active:not-disabled:scale-98"
          >
            {buttonContent}
          </Button>
        </div>
      </div>

      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {isJustAdded ? "Added to cart" : ""}
      </span>
    </div>
  );
}

export function ProductNotFound() {
  return (
    <div className="mx-auto flex max-w-page-max flex-col items-start gap-4 px-4 py-12 md:px-8">
      <h1 className="type-headline text-ink">Product not found</h1>
      <p className="max-w-prose type-body text-ink-muted">
        This product may have been archived or the link may be out of date.
      </p>
      <Link to="/" className={buttonVariants({ variant: "secondary" })}>
        Back to store
      </Link>
    </div>
  );
}

function ProductPageSkeleton() {
  return (
    <div className="mx-auto max-w-page-max md:px-8 md:py-6" role="status" aria-busy="true">
      <span className="sr-only">Loading product</span>
      <div className="flex flex-col gap-6 md:gap-8 lg:flex-row lg:items-start lg:gap-12 2xl:gap-16">
        <Skeleton className="product-gallery-stage aspect-square rounded-none md:rounded-md" />
        <div className="product-details-col flex flex-col gap-4 px-4 md:px-0">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-8 w-32" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    </div>
  );
}
