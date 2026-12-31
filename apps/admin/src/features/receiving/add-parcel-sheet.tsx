import {
  getGetBatchQueryKey,
  getListBatchesQueryKey,
  problemNotice,
  useAddBatchParcel,
  useListChinaOrders,
  type ChinaOrderSummary,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { LoadError } from "@/components/load-error";
import { SearchBox } from "@/components/search-box";
import { isPositiveWeightInput } from "@/features/receiving/batch-labels";
import { formatChinaOrderDate } from "@/features/receiving/china-order-labels";
import { formatChinaPlatform } from "@/features/receiving/platform-labels";
import { formatCny, formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

/** 520px side sheet for picking an ordered China order to add as a parcel to a batch. */
export function AddParcelSheet({
  batchId,
  existingOrderIds,
  open,
  onOpenChange,
}: {
  batchId: number;
  existingOrderIds: ReadonlySet<number>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [weightKg, setWeightKg] = useState("");
  const [weightError, setWeightError] = useState<string | null>(null);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  useEffect(() => {
    if (open) {
      setSearch("");
      setSelectedOrderId(null);
      setWeightKg("");
      setWeightError(null);
      setSummary({});
    }
  }, [open]);

  const trimmedSearch = search.trim();
  const ordersQuery = useListChinaOrders(
    {
      status: "ordered",
      q: trimmedSearch.length > 0 ? trimmedSearch : undefined,
      page: 0,
      size: 50,
    },
    { query: { enabled: open } },
  );

  const addMutation = useAddBatchParcel({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batchId) }),
          queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() }),
        ]);
        onOpenChange(false);
      },
      onError: (error) => {
        setSummary({ notice: problemNotice(error, "form") });
      },
    },
  });

  const submitAdd = () => {
    setSummary({});
    setWeightError(null);
    if (selectedOrderId == null) {
      setSummary({
        items: [{ id: "add-parcel-search", message: "Pick a China order to add." }],
      });
      return;
    }
    if (!isPositiveWeightInput(weightKg)) {
      const msg = "Enter a weight above 0 with up to 3 decimal places.";
      setWeightError(msg);
      setSummary({ items: [{ id: "add-parcel-weight", message: msg }] });
      return;
    }
    const cleanWeight = weightKg.trim();
    addMutation.mutate({
      id: batchId,
      data: {
        chinaOrderId: selectedOrderId,
        weightKg: cleanWeight.length > 0 ? cleanWeight : null,
      },
    });
  };

  const orders = ordersQuery.data?.items ?? [];

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && addMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>Add China order parcel</SheetTitle>
        </SheetHeader>

        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-6">
            <ErrorSummary {...summary}>
              {summary.notice?.kind === "offline" && (
                <Button type="button" variant="secondary" size="sm" onClick={submitAdd}>
                  Try again
                </Button>
              )}
            </ErrorSummary>

            <div className="flex flex-col gap-2">
              <SearchBox
                value={search}
                onSearch={setSearch}
                label="Search ordered China orders"
                placeholder="Order no., tracking, courier or product"
              />
              <p className="type-caption text-ink-muted">
                Only ordered China orders can be added. Split orders already in another batch can be
                picked again here.
              </p>
            </div>

            {ordersQuery.isError && (
              <LoadError
                error={ordersQuery.error}
                isStale={ordersQuery.data !== undefined}
                isRetrying={ordersQuery.isFetching}
                onRetry={() => void ordersQuery.refetch()}
              />
            )}

            {ordersQuery.isPending ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-16 rounded-md" />
                <Skeleton className="h-16 rounded-md" />
                <Skeleton className="h-16 rounded-md" />
              </div>
            ) : orders.length === 0 ? (
              <p className="rounded-md border border-line bg-surface-sunken p-4 type-body-sm text-ink-muted">
                {trimmedSearch.length > 0
                  ? "No ordered China orders match that search."
                  : "No ordered China orders available yet."}
              </p>
            ) : (
              <ul role="listbox" aria-label="Ordered China orders" className="flex flex-col gap-2">
                {orders.map((order) => (
                  <OrderOptionRow
                    key={order.id}
                    order={order}
                    alreadyInBatch={existingOrderIds.has(order.id)}
                    selected={selectedOrderId === order.id}
                    onSelect={() => setSelectedOrderId(order.id)}
                  />
                ))}
              </ul>
            )}

            <Field data-invalid={!!weightError}>
              <FieldLabel htmlFor="add-parcel-weight">Parcel weight in kg (Optional)</FieldLabel>
              <Input
                id="add-parcel-weight"
                inputMode="decimal"
                placeholder="e.g. 1.750"
                value={weightKg}
                aria-invalid={!!weightError}
                onChange={(event) => {
                  setWeightKg(event.target.value);
                  if (weightError) setWeightError(null);
                }}
              />
              <FieldDescription>
                From the forwarder app. You can also enter or change it later.
              </FieldDescription>
              {weightError && <FieldError errors={[{ message: weightError }]} />}
            </Field>
          </div>

          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={addMutation.isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={addMutation.isPending || selectedOrderId == null}
              aria-busy={addMutation.isPending}
              onClick={submitAdd}
            >
              {addMutation.isPending ? "Adding…" : "Add parcel"}
            </Button>
          </SheetFooter>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function OrderOptionRow({
  order,
  alreadyInBatch,
  selected,
  onSelect,
}: {
  order: ChinaOrderSummary;
  alreadyInBatch: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const firstItem = order.items[0];
  return (
    <li>
      <button
        type="button"
        role="option"
        aria-selected={selected}
        disabled={alreadyInBatch}
        onClick={onSelect}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-1 rounded-md border p-3 text-left transition-control",
          alreadyInBatch
            ? "cursor-not-allowed border-line bg-surface-sunken text-ink-muted opacity-70"
            : selected
              ? "border-primary bg-primary-soft text-ink"
              : "border-line bg-surface-raised text-ink hover:bg-shelf",
        )}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="type-label break-all">{order.platformOrderNo}</span>
          {alreadyInBatch ? (
            <Badge tone="neutral" plain>
              In this batch
            </Badge>
          ) : selected ? (
            <CheckIcon
              className="size-4 shrink-0 text-primary"
              strokeWidth={2}
              aria-hidden="true"
            />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 type-caption text-ink-muted tabular-nums">
          <span>
            {formatChinaPlatform(order.platform)} · {formatChinaOrderDate(order.orderedOn)}
          </span>
          <span>
            {formatCount(order.totalQuantity)} {order.totalQuantity === 1 ? "unit" : "units"} ·{" "}
            {formatCny(order.totalCny)}
          </span>
        </div>
        {firstItem && (
          <p className="line-clamp-1 type-caption text-ink-muted">
            {firstItem.productName}
            {firstItem.variantLabel ? ` (${firstItem.variantLabel})` : ""} ×{" "}
            {formatCount(firstItem.quantity)}
            {order.itemCount > 1 ? ` (+${formatCount(order.itemCount - 1)} more)` : ""}
          </p>
        )}
      </button>
    </li>
  );
}
