import { problemOf, useGetVariantStock, type StockItem } from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import { Card, CardContent } from "@solid-tech/ui/components/card";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { LoadError } from "@/components/load-error";
import { CountDialog } from "@/features/inventory/count-dialog";
import { MovementsPanel } from "@/features/inventory/movements-panel";
import { SaleState } from "@/features/inventory/stock-page";
import { cn } from "@/lib/utils";

/** One variant's stock on hand, reserved and available (business-flow, Stock ledger). */
export function VariantStockPage({ variantId, page }: { variantId: number; page: number }) {
  const isValidId = Number.isInteger(variantId) && variantId > 0;
  const stockQuery = useGetVariantStock(variantId, {
    query: {
      enabled: isValidId,
      // Once the API has answered, asking again gives the same answer (no such variant).
      retry: (failureCount, error) => !problemOf(error) && failureCount < 3,
    },
  });
  const item = stockQuery.data;

  return (
    <div className="flex flex-col gap-4">
      <BackToStock />
      {!isValidId || problemOf(stockQuery.error)?.code === "NOT_FOUND" ? (
        <VariantNotFound />
      ) : (
        <>
          {stockQuery.isError && (
            <Card>
              <LoadError
                error={stockQuery.error}
                isStale={item !== undefined}
                isRetrying={stockQuery.isFetching}
                onRetry={() => void stockQuery.refetch()}
              />
            </Card>
          )}
          {item ? (
            <VariantStock item={item} page={page} />
          ) : (
            !stockQuery.isError && (
              <Card>
                <CardContent className="py-8 type-body-sm text-ink-muted">
                  Loading stock…
                </CardContent>
              </Card>
            )
          )}
        </>
      )}
    </div>
  );
}

function VariantStock({ item, page }: { item: StockItem; page: number }) {
  const navigate = useNavigate({ from: "/stock/$variantId" });
  const queryClient = useQueryClient();
  const [isCounting, setIsCounting] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");

  return (
    <>
      <header className="flex flex-wrap items-center gap-4">
        <PhotoTile
          src={item.thumbnailUrl}
          className={cn("size-16", !item.isActive && "opacity-50")}
        />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <h1 translate="no" className="type-page-title text-balance wrap-anywhere text-ink">
            {item.productName}
          </h1>
          {item.variantLabel && (
            <p className="type-body wrap-anywhere text-ink-muted">{item.variantLabel}</p>
          )}
          <SaleState item={item} />
        </div>
        <Button className="max-md:w-full" onClick={() => setIsCounting(true)}>
          Correct count
        </Button>
      </header>
      <p role="status" className="sr-only">
        {savedMessage}
      </p>
      <CountDialog
        open={isCounting}
        item={item}
        onOpenChange={setIsCounting}
        onSaved={(movement) => {
          setIsCounting(false);
          setSavedMessage(`Count saved. Stock on hand is now ${movement.stockAfter}.`);
          // The new movement is on the first page.
          void navigate({ search: {}, state: true, replace: true });
          // Products, searches and the stock pages all show stock, so none of them is fresh now.
          void queryClient.invalidateQueries();
        }}
      />

      <dl className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <StockTile label="On hand" value={item.onHand}>
          Units in the shop
        </StockTile>
        <StockTile label="Reserved" value={item.reserved} isHighlighted={item.reserved > 0}>
          Held for website orders
        </StockTile>
        {/* An archived variant has nothing available: it isn't for sale. */}
        {item.isActive && (
          <StockTile label="Available" value={item.available} className="max-md:col-span-2">
            Can be sold now
          </StockTile>
        )}
      </dl>

      <MovementsPanel variantId={item.variantId} page={page} />
    </>
  );
}

function StockTile({
  label,
  value,
  isHighlighted = false,
  className,
  children,
}: {
  label: string;
  value: number;
  isHighlighted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-lg p-5 shadow-border",
        isHighlighted ? "bg-primary-soft" : "bg-surface-raised",
        className,
      )}
    >
      <dt className="type-body-sm font-medium text-ink-muted">{label}</dt>
      <dd className={cn("type-stat tabular-nums", isHighlighted ? "text-primary" : "text-ink")}>
        {value}
      </dd>
      <dd className="type-caption text-ink-muted">{children}</dd>
    </div>
  );
}

/** Back to the list as it was left: the row that opened this page passed its search along. */
function BackToStock() {
  const stockSearch = useLocation({ select: (location) => location.state.stockSearch });
  return (
    <Link
      to="/stock"
      search={stockSearch ?? {}}
      className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Back to stock
    </Link>
  );
}

function VariantNotFound() {
  return (
    <Callout tone="danger">
      <NoticeIcon kind="problem" strokeWidth={2} />
      <CalloutTitle>We can’t find that variant.</CalloutTitle>
      <CalloutDescription>Pick it from the stock list instead.</CalloutDescription>
      <CalloutActions>
        <Link to="/stock" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Go to stock
        </Link>
      </CalloutActions>
    </Callout>
  );
}
