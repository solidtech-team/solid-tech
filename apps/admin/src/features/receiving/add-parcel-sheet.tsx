import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetBatchQueryKey,
  getListBatchesQueryKey,
  problemNotice,
  useAddBatchParcel,
  useListChinaOrders,
  type ChinaOrderSummary,
  type FormFieldError,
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
import { useForm, type FieldErrors } from "react-hook-form";
import * as z from "zod";
import { LoadError } from "@/components/load-error";
import { SearchBox } from "@/components/search-box";
import { isPositiveWeightInput } from "@/features/receiving/batch-labels";
import { formatChinaOrderDate } from "@/features/receiving/china-order-labels";
import { formatChinaPlatform } from "@/features/receiving/platform-labels";
import { formatCny, formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

const addParcelSchema = z.object({
  chinaOrderId: z.string().min(1, "Pick a China order to add."),
  weightKg: z
    .string()
    .optional()
    .refine(
      (value) => isPositiveWeightInput(value ?? ""),
      "Enter a weight above 0 with up to 3 decimal places.",
    ),
});

type AddParcelFormValues = z.infer<typeof addParcelSchema>;

const inputIds: Record<string, string> = {
  chinaOrderId: "add-parcel-orders",
  weightKg: "add-parcel-weight",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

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
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<AddParcelFormValues>({
    resolver: zodResolver(addParcelSchema),
    defaultValues: { chinaOrderId: "", weightKg: "" },
  });

  useEffect(() => {
    if (open) {
      setSearch("");
      form.reset({ chinaOrderId: "", weightKg: "" });
      setSummary({});
    }
  }, [open, form]);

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
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const handleSearchChange = (next: string) => {
    setSearch(next);
    if (form.getValues("chinaOrderId") !== "") {
      form.setValue("chinaOrderId", "", { shouldValidate: false });
    }
  };

  const onValid = (values: AddParcelFormValues) => {
    setSummary({});
    const cleanWeight = values.weightKg?.trim() ?? "";
    addMutation.mutate({
      id: batchId,
      data: {
        chinaOrderId: Number(values.chinaOrderId),
        weightKg: cleanWeight.length > 0 ? cleanWeight : null,
      },
    });
  };

  const onInvalid = (formErrors: FieldErrors<AddParcelFormValues>) => {
    const items: ErrorSummaryItem[] = [];
    for (const [name, err] of Object.entries(formErrors)) {
      if (err?.message) {
        items.push({ id: inputIds[name], message: String(err.message) });
      }
    }
    setSummary({ items });
  };

  const submitForm = form.handleSubmit(onValid, onInvalid);
  const selectedOrderId = form.watch("chinaOrderId");
  const { errors } = form.formState;

  const orders = ordersQuery.data?.items ?? [];
  const totalMatching = ordersQuery.data?.totalItems ?? 0;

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
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void submitForm()}
                >
                  Try again
                </Button>
              )}
            </ErrorSummary>

            <div className="flex flex-col gap-2">
              <SearchBox
                value={search}
                onSearch={handleSearchChange}
                label="Search ordered China orders"
                placeholder="Order no., tracking, courier or product"
              />
              <p className="type-caption text-ink-muted">
                Only ordered China orders can be added. Split orders already in another batch can be
                picked again here.
              </p>
            </div>

            <form
              id="add-parcel-form"
              noValidate
              onSubmit={submitForm}
              className="flex flex-col gap-5"
            >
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
                <div className="flex flex-col gap-2">
                  <ul
                    id={inputIds.chinaOrderId}
                    role="listbox"
                    aria-label="Ordered China orders"
                    className="flex flex-col gap-2"
                  >
                    {orders.map((order) => (
                      <OrderOptionRow
                        key={order.id}
                        order={order}
                        alreadyInBatch={existingOrderIds.has(order.id)}
                        disabled={addMutation.isPending}
                        selected={selectedOrderId === String(order.id)}
                        onSelect={() => {
                          form.setValue("chinaOrderId", String(order.id), {
                            shouldValidate: true,
                          });
                          form.clearErrors("chinaOrderId");
                        }}
                      />
                    ))}
                  </ul>
                  {totalMatching > orders.length && (
                    <p className="type-caption text-ink-muted tabular-nums">
                      Showing {formatCount(orders.length)} of {formatCount(totalMatching)}. Search
                      to find the rest.
                    </p>
                  )}
                  <FieldError errors={[errors.chinaOrderId]} />
                </div>
              )}

              <Field data-invalid={!!errors.weightKg}>
                <FieldLabel htmlFor={inputIds.weightKg}>Parcel weight in kg (Optional)</FieldLabel>
                <Input
                  id={inputIds.weightKg}
                  inputMode="decimal"
                  placeholder="e.g. 1.750"
                  disabled={addMutation.isPending}
                  aria-invalid={!!errors.weightKg}
                  {...form.register("weightKg")}
                />
                <FieldDescription>
                  From the forwarder app. You can also enter or change it later.
                </FieldDescription>
                <FieldError errors={[errors.weightKg]} />
              </Field>
            </form>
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
              type="submit"
              form="add-parcel-form"
              disabled={addMutation.isPending || selectedOrderId === ""}
              aria-busy={addMutation.isPending}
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
  disabled,
  selected,
  onSelect,
}: {
  order: ChinaOrderSummary;
  alreadyInBatch: boolean;
  disabled: boolean;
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
        disabled={alreadyInBatch || disabled}
        onClick={onSelect}
        className={cn(
          "flex w-full cursor-pointer flex-col gap-1 rounded-md border p-3 text-left transition-control disabled:cursor-not-allowed",
          alreadyInBatch
            ? "border-line bg-surface-sunken text-ink-muted opacity-70"
            : selected
              ? "border-primary bg-primary-soft text-ink"
              : "border-line bg-surface-raised text-ink hover:bg-shelf disabled:opacity-70",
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
