import { useListStockMovements, type StockMovement } from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardDescription, CardHeader } from "@solid-tech/ui/components/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { keepPreviousData } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { LoadError } from "@/components/load-error";
import { Pager } from "@/components/pager";
import { RefetchDim } from "@/components/refetch-dim";
import { formatChange, movementReasons } from "@/features/inventory/movement-labels";
import { formatShopDateTime } from "@/lib/phnom-penh-time";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 20;

/** Everything that changed a variant's stock, newest first (business-flow, Stock ledger). */
export function MovementsPanel({ variantId, page }: { variantId: number; page: number }) {
  const navigate = useNavigate({ from: "/stock/$variantId" });
  const movementsQuery = useListStockMovements(
    variantId,
    { page, size: PAGE_SIZE },
    { query: { placeholderData: keepPreviousData } },
  );
  const data = movementsQuery.data;
  // `state` keeps the stock list's search for the way back.
  const goToPage = (nextPage: number) =>
    void navigate({ search: { page: nextPage || undefined }, state: true, replace: true });

  return (
    <Card>
      <CardHeader className="border-b border-line px-4 md:px-5">
        <h2 className="type-section-title text-ink">Movements</h2>
        <CardDescription>Never edited. A mistake is fixed with a new movement.</CardDescription>
      </CardHeader>
      {movementsQuery.isError && (
        <LoadError
          error={movementsQuery.error}
          isStale={data !== undefined}
          isRetrying={movementsQuery.isFetching}
          onRetry={() => void movementsQuery.refetch()}
        />
      )}
      {data ? (
        <RefetchDim isStale={movementsQuery.isPlaceholderData}>
          {data.items.length > 0 ? (
            <Movements items={data.items} />
          ) : (
            <PanelText>
              {data.totalItems > 0 ? (
                <span className="flex flex-col items-start gap-3">
                  Nothing on this page.
                  <Button variant="secondary" size="sm" onClick={() => goToPage(0)}>
                    Go to first page
                  </Button>
                </span>
              ) : (
                "No changes yet."
              )}
            </PanelText>
          )}
          <Pager page={page} shown={data} noun="movement" onPageChange={goToPage} />
        </RefetchDim>
      ) : (
        !movementsQuery.isError && <PanelText>Loading movements…</PanelText>
      )}
    </Card>
  );
}

function PanelText({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 type-body-sm text-ink-muted md:px-5">{children}</p>;
}

function Movements({ items }: { items: StockMovement[] }) {
  return (
    <>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>What happened</TableHead>
              <TableHead className="text-right">Change</TableHead>
              <TableHead className="text-right">Stock after</TableHead>
              <TableHead className="w-1/3">Note</TableHead>
              <TableHead>By</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((movement) => (
              <TableRow key={movement.id}>
                <TableCell className="text-ink-muted">
                  <When movement={movement} />
                </TableCell>
                <TableCell>
                  <ReasonBadge movement={movement} />
                </TableCell>
                <TableCell className="text-right">
                  <Change movement={movement} />
                </TableCell>
                <TableCell className="text-right tabular-nums">{movement.stockAfter}</TableCell>
                <TableCell className="min-w-32 wrap-anywhere whitespace-normal">
                  {movement.note}
                </TableCell>
                <TableCell className="min-w-28 wrap-anywhere whitespace-normal">
                  {movement.createdByName ?? "System"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y divide-line md:hidden">
        {items.map((movement) => (
          <li key={movement.id} className="flex flex-col gap-2 p-4 type-body-sm text-ink-muted">
            <div className="flex items-center justify-between gap-3">
              <ReasonBadge movement={movement} />
              <Change movement={movement} />
            </div>
            {movement.note && <p className="wrap-anywhere text-ink">{movement.note}</p>}
            <div className="flex flex-wrap justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 wrap-anywhere">
                <When movement={movement} /> · {movement.createdByName ?? "System"}
              </p>
              <p className="tabular-nums">
                Stock after <span className="font-semibold text-ink">{movement.stockAfter}</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function When({ movement }: { movement: StockMovement }) {
  return (
    <time dateTime={movement.createdAt} className="tabular-nums">
      {formatShopDateTime(movement.createdAt)}
    </time>
  );
}

export function ReasonBadge({ movement }: { movement: StockMovement }) {
  const { label, tone } = movementReasons[movement.reason];
  return (
    <Badge tone={tone} plain>
      {label}
    </Badge>
  );
}

/** Units in are green; units out stay in ink, because most of them are sales. */
export function Change({ movement }: { movement: StockMovement }) {
  return (
    <span
      className={cn(
        "font-semibold tabular-nums",
        movement.quantityChange > 0 ? "text-success" : "text-ink",
      )}
    >
      {formatChange(movement.quantityChange)}
    </span>
  );
}
