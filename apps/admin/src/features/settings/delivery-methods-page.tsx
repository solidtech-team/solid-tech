import {
  useListDeliveryMethods,
  type CostPayer,
  type DeliveryMethod,
  type DeliveryZone,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardContent, CardFooter } from "@solid-tech/ui/components/card";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { useState } from "react";
import { LoadError } from "@/components/load-error";
import { SettingsHeader } from "@/components/settings-header";
import { DeliveryMethodSheet } from "@/features/settings/delivery-method-sheet";
import { formatUsd } from "@/lib/format";

const ZONE_LABELS: Record<DeliveryZone, string> = {
  pickup: "Pickup",
  phnom_penh: "Phnom Penh",
  province: "Province",
};

const PAYER_LABELS: Record<CostPayer, string> = {
  shop: "Shop",
  customer: "Customer",
};

export function formatTransitRule(method: Pick<DeliveryMethod, "transitDays" | "sameDayCutoff">) {
  if (method.transitDays === null) return "Manual only";
  if (method.transitDays === 0) return "Same day (19:30)";
  const days = method.transitDays === 1 ? "Next day" : `${method.transitDays} days`;
  if (method.sameDayCutoff) {
    return `Before ${method.sameDayCutoff} same day, else ${days.toLowerCase()}`;
  }
  return `${days} (19:30)`;
}

export function DeliveryMethodsPage() {
  const methodsQuery = useListDeliveryMethods();
  const [editing, setEditing] = useState<DeliveryMethod | null>(null);
  const methods = methodsQuery.data;

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader />

      {methodsQuery.isError && (
        <Card>
          <LoadError
            error={methodsQuery.error}
            isStale={methods !== undefined}
            isRetrying={methodsQuery.isFetching}
            onRetry={() => void methodsQuery.refetch()}
          />
        </Card>
      )}

      {methodsQuery.isError && methods === undefined ? null : methods === undefined ? (
        <Card aria-label="Loading delivery methods…">
          <CardContent className="flex flex-col gap-3 p-5">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </CardContent>
        </Card>
      ) : (
        <Card>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Method</TableHead>
                  <TableHead>Zone</TableHead>
                  <TableHead>Courier</TableHead>
                  <TableHead>Transit rule</TableHead>
                  <TableHead numeric>Fee</TableHead>
                  <TableHead numeric>Cost</TableHead>
                  <TableHead numeric />
                </TableRow>
              </TableHeader>
              <TableBody>
                {methods.map((method) => (
                  <TableRow key={method.id}>
                    <TableCell className="whitespace-normal wrap-anywhere">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="type-label text-ink">{method.name}</span>
                        {!method.isActive && <Badge tone="neutral">Inactive</Badge>}
                      </div>
                      <span className="block type-caption text-ink-muted">{method.code}</span>
                    </TableCell>
                    <TableCell className="text-ink-muted">{ZONE_LABELS[method.zone]}</TableCell>
                    <TableCell className="whitespace-normal text-ink-muted">
                      <span className="block">
                        {method.zone === "pickup"
                          ? "Nobody"
                          : `${PAYER_LABELS[method.costPaidBy]} pays`}
                      </span>
                      {method.allowsPayOnDelivery && (
                        <span className="block type-caption text-ink-faint">Pay on delivery</span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-normal wrap-anywhere text-ink-muted">
                      {formatTransitRule(method)}
                    </TableCell>
                    <TableCell numeric className="text-ink">
                      {formatUsd(method.defaultFee)}
                    </TableCell>
                    <TableCell numeric className="text-ink-muted">
                      {formatUsd(method.defaultCost)}
                    </TableCell>
                    <TableCell numeric>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setEditing(method)}
                      >
                        Edit
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y divide-line md:hidden">
            {methods.map((method) => (
              <li key={method.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="type-label wrap-anywhere text-ink">{method.name}</span>
                      {!method.isActive && <Badge tone="neutral">Inactive</Badge>}
                    </div>
                    <p className="type-caption text-ink-muted">
                      {ZONE_LABELS[method.zone]} ·{" "}
                      {method.zone === "pickup"
                        ? "No courier"
                        : `${PAYER_LABELS[method.costPaidBy]} pays courier`}
                      {method.allowsPayOnDelivery ? " · Pay on delivery" : ""}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditing(method)}
                  >
                    Edit
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-ink-muted tabular-nums">
                  <span>{formatTransitRule(method)}</span>
                  <span>
                    Fee {formatUsd(method.defaultFee)} · Cost {formatUsd(method.defaultCost)}
                  </span>
                </div>
              </li>
            ))}
          </ul>

          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              New orders use these default fees, estimated courier costs and auto-delivery rules.
              Existing orders keep the amounts saved when they were created.
            </p>
          </CardFooter>
        </Card>
      )}

      <DeliveryMethodSheet
        method={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      />
    </div>
  );
}
