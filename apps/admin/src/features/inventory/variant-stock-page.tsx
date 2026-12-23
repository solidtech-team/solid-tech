import {
  problemOf,
  useGetVariantStock,
  type StockItem,
  type StockMovement,
} from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import { Card } from "@solid-tech/ui/components/card";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";
import { useState } from "react";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { LoadError } from "@/components/load-error";
import { CountDialog } from "@/features/inventory/count-dialog";
import { movementReasons } from "@/features/inventory/movement-labels";
import { MovementsPanel } from "@/features/inventory/movements-panel";
import { RemovalDialog } from "@/features/inventory/removal-dialog";
import { SaleState } from "@/features/inventory/stock-page";
import { formatCount } from "@/lib/format";
import { useStaffSession } from "@/lib/staff-session";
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
            !stockQuery.isError && <VariantStockSkeleton />
          )}
        </>
      )}
    </div>
  );
}

function VariantStock({ item, page }: { item: StockItem; page: number }) {
  const navigate = useNavigate({ from: "/stock/$variantId" });
  const queryClient = useQueryClient();
  const { role } = useStaffSession();
  const [isCounting, setIsCounting] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");

  const handleSaved = (movement: StockMovement) => {
    setIsCounting(false);
    setIsRemoving(false);
    setSavedMessage(
      `${movementReasons[movement.reason].label} saved. Stock on hand is now ${formatCount(movement.stockAfter)}.`,
    );
    // The new movement is on the first page.
    void navigate({ search: {}, state: true, replace: true });
    // Products, searches and the stock pages all show stock, so none of them is fresh now.
    void queryClient.invalidateQueries();
  };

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
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:flex-col-reverse">
          {/* Only an admin records damage or a gift (business-flow, Stock ledger). */}
          {role === "admin" && (
            <Button variant="secondary" onClick={() => setIsRemoving(true)}>
              Record damage or gift
            </Button>
          )}
          <Button onClick={() => setIsCounting(true)}>Correct count</Button>
        </div>
      </header>
      <p role="status" className="sr-only">
        {savedMessage}
      </p>
      <CountDialog
        open={isCounting}
        item={item}
        onOpenChange={setIsCounting}
        onSaved={handleSaved}
      />
      {role === "admin" && (
        <RemovalDialog
          open={isRemoving}
          item={item}
          onOpenChange={setIsRemoving}
          onSaved={handleSaved}
        />
      )}

      <FigureStrip>
        <FigureItem label="On hand" value={formatCount(item.onHand)} footnote="Units in the shop" />
        <FigureItem
          label="Reserved"
          value={formatCount(item.reserved)}
          footnote="Held for website orders"
          className={cn("border-l", item.reserved > 0 && "text-primary")}
        />
        {/* An archived variant has nothing available: it isn't for sale. */}
        {item.isActive && (
          <FigureItem
            label="Available"
            value={formatCount(item.available)}
            footnote="Can be sold now"
            className="max-md:col-span-2 max-md:border-t md:border-l"
          />
        )}
      </FigureStrip>

      <MovementsPanel variantId={item.variantId} page={page} />
    </>
  );
}

function VariantStockSkeleton() {
  return (
    <div className="flex appear-late flex-col gap-4">
      <p role="status" className="sr-only">
        Loading stock…
      </p>
      <div aria-hidden="true" className="flex items-center gap-4">
        <Skeleton className="size-16 shrink-0" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className="h-4 w-1/5" />
        </div>
      </div>
      <Skeleton className="h-24 rounded-lg" />
      <Skeleton className="h-64 rounded-lg" />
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
      className="-my-3 -ml-1 inline-flex min-h-tap-target w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ChevronLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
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
