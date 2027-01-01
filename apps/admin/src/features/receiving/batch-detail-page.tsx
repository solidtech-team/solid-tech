import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetBatchQueryKey,
  getListBatchesQueryKey,
  problemNotice,
  useGetBatch,
  useRemoveBatchParcel,
  useUpdateBatch,
  useUpdateBatchParcel,
  type BatchDetail,
  type BatchParcel,
  type FeeBasis,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  CheckIcon,
  LockIcon,
  PackageIcon,
  PencilIcon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { LoadError } from "@/components/load-error";
import { SegmentedControl } from "@/components/segmented-control";
import { AddParcelSheet } from "@/features/receiving/add-parcel-sheet";
import {
  batchStatusTone,
  FEE_BASIS_OPTIONS,
  formatBatchStatus,
  formatFeeBasisPhrase,
  isPositiveWeightInput,
  todayPhnomPenhIso,
} from "@/features/receiving/batch-labels";
import { formatChinaOrderDate } from "@/features/receiving/china-order-labels";
import { formatChinaPlatform } from "@/features/receiving/platform-labels";
import { SendBatchDialog } from "@/features/receiving/send-batch-dialog";
import { formatCny, formatCount, formatUsd } from "@/lib/format";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const editBatchSchema = z.object({
  feeBasis: z.enum(["weight", "volume"]),
  forwarderTracking: z
    .string()
    .max(100, "Enter a tracking code of up to 100 characters.")
    .optional(),
  totalWeightKg: z
    .string()
    .optional()
    .refine(
      (value) => isPositiveWeightInput(value ?? ""),
      "Enter a weight above 0 with up to 3 decimal places.",
    ),
  sentOn: z
    .string()
    .optional()
    .refine((value) => {
      const trimmed = (value ?? "").trim();
      if (!trimmed) return true;
      return DATE_PATTERN.test(trimmed);
    }, "Enter a valid date.")
    .refine((value) => {
      const trimmed = (value ?? "").trim();
      if (!trimmed) return true;
      return trimmed <= todayPhnomPenhIso();
    }, "Sent date can't be in the future."),
  note: z.string().max(1000, "Enter a note of up to 1,000 characters.").optional(),
});

type EditBatchFormValues = z.infer<typeof editBatchSchema>;

const inputIds: Record<string, string> = {
  feeBasis: "edit-batch-fee-basis",
  forwarderTracking: "edit-batch-tracking",
  totalWeightKg: "edit-batch-total-weight",
  sentOn: "edit-batch-sent-on",
  note: "edit-batch-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

/** Admin-only Batch detail page (business-flow, step 4). */
export function BatchDetailPage({ batchId }: { batchId: number }) {
  const isValidBatchId = Number.isInteger(batchId) && batchId > 0;
  const batchQuery = useGetBatch(batchId, {
    query: { enabled: isValidBatchId, staleTime: 0 },
  });
  const batch = batchQuery.data;

  if (!isValidBatchId) {
    return (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <BackToBatches />
        <Callout tone="danger">
          <NoticeIcon kind="problem" strokeWidth={2} />
          <CalloutTitle>We can&apos;t find that batch.</CalloutTitle>
          <CalloutDescription>
            Go back to Batches and pick the batch you want to open.
          </CalloutDescription>
          <CalloutActions>
            <Link
              to="/buying/batches"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Go to batches
            </Link>
          </CalloutActions>
        </Callout>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <BackToBatches />

      {batchQuery.isError && (
        <LoadError
          error={batchQuery.error}
          isStale={batch !== undefined}
          isRetrying={batchQuery.isFetching}
          onRetry={() => void batchQuery.refetch()}
        />
      )}

      {batch ? (
        <BatchDetailContent batch={batch} />
      ) : (
        !batchQuery.isError && (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-12 w-2/3 rounded-md" />
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-64 rounded-lg" />
          </div>
        )
      )}
    </div>
  );
}

function BackToBatches() {
  return (
    <Link
      to="/buying/batches"
      className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Back to batches
    </Link>
  );
}

function BatchDetailContent({ batch }: { batch: BatchDetail }) {
  const [addParcelOpen, setAddParcelOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const existingOrderIds = useMemo(
    () => new Set(batch.parcels.map((parcel) => parcel.chinaOrderId)),
    [batch.parcels],
  );
  const totalUnits = batch.parcels.reduce((sum, parcel) => sum + parcel.totalQuantity, 0);

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="type-page-title text-ink">{batch.batchCode}</h1>
            <Badge tone={batchStatusTone(batch.status)}>{formatBatchStatus(batch.status)}</Badge>
          </div>
          <p className="type-body-sm wrap-anywhere text-ink-muted">
            {batch.forwarderName} · {formatFeeBasisPhrase(batch.feeBasis)}
            {batch.sentOn ? ` · Sent ${formatChinaOrderDate(batch.sentOn)}` : ""} · Recorded by{" "}
            {batch.createdByName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {batch.status === "collecting" && (
            <Button type="button" onClick={() => setSendOpen(true)}>
              <SendIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Mark sent
            </Button>
          )}
          {!batch.editable && (
            <span className="inline-flex h-control-md items-center gap-1 px-2 type-body-sm text-ink-muted">
              <LockIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Locked
            </span>
          )}
        </div>
      </header>

      <FigureStrip label="Batch summary">
        <FigureItem
          label="Parcels"
          value={formatCount(batch.parcels.length)}
          footnote={
            batch.parcels.length > 0
              ? `${formatCount(totalUnits)} ${totalUnits === 1 ? "unit" : "units"} across orders`
              : batch.editable
                ? "Add ordered China orders"
                : "No China orders"
          }
          className="max-md:col-span-2"
        />
        <FigureItem
          label="Total weight"
          value={batch.totalWeightKg ? `${batch.totalWeightKg} kg` : "—"}
          footnote="From forwarder app"
          className="max-md:col-span-2 max-md:border-t md:border-l"
        />
        <FigureItem
          label="Forwarder fee"
          value={batch.feeUsd ? formatUsd(batch.feeUsd) : "—"}
          footnote={
            batch.arrivedOn
              ? `Arrived ${formatChinaOrderDate(batch.arrivedOn)}`
              : batch.sentOn
                ? `Sent ${formatChinaOrderDate(batch.sentOn)}`
                : "Not sent yet"
          }
          className="max-md:col-span-2 max-md:border-t md:border-l"
        />
      </FigureStrip>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_var(--spacing-side-panel)]">
        <ParcelsCard batch={batch} onAddParcel={() => setAddParcelOpen(true)} />
        <BatchDetailsCard key={batch.id} batch={batch} />
      </div>

      <AddParcelSheet
        batchId={batch.id}
        existingOrderIds={existingOrderIds}
        open={addParcelOpen}
        onOpenChange={setAddParcelOpen}
      />

      <SendBatchDialog batch={batch} open={sendOpen} onOpenChange={setSendOpen} />
    </>
  );
}

function ParcelsCard({ batch, onAddParcel }: { batch: BatchDetail; onAddParcel: () => void }) {
  const queryClient = useQueryClient();
  const [editingParcelId, setEditingParcelId] = useState<number | null>(null);
  const [weightInput, setWeightInput] = useState("");
  const [weightError, setWeightError] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<BatchParcel | null>(null);
  const desktopWeightRef = useRef<HTMLInputElement>(null);
  const mobileWeightRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editingParcelId === null) return;
    const desktop = desktopWeightRef.current;
    const mobile = mobileWeightRef.current;
    if (desktop && desktop.offsetParent !== null) {
      desktop.focus();
    } else if (mobile && mobile.offsetParent !== null) {
      mobile.focus();
    } else {
      (desktop ?? mobile)?.focus();
    }
  }, [editingParcelId]);

  const updateParcelMutation = useUpdateBatchParcel({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batch.id) }),
          queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() }),
        ]);
        setEditingParcelId(null);
        setWeightError(null);
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const removeParcelMutation = useRemoveBatchParcel({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batch.id) }),
          queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() }),
        ]);
        setConfirmRemove(null);
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const isRemovingAny = removeParcelMutation.isPending;

  const startWeightEdit = (parcel: BatchParcel) => {
    setEditingParcelId(parcel.id);
    setWeightInput(parcel.weightKg ?? "");
    setWeightError(null);
  };

  const saveWeight = (parcelId: number) => {
    if (!isPositiveWeightInput(weightInput)) {
      setWeightError("Enter a weight above 0 with up to 3 decimal places.");
      return;
    }
    setWeightError(null);
    const trimmed = weightInput.trim();
    updateParcelMutation.mutate({
      id: batch.id,
      parcelId,
      data: { weightKg: trimmed.length > 0 ? trimmed : null },
    });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4 border-b border-line py-4">
        <CardTitle>Parcels</CardTitle>
        {batch.editable && (
          <Button type="button" variant="secondary" size="sm" onClick={onAddParcel}>
            <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Add parcel
          </Button>
        )}
      </CardHeader>

      {batch.parcels.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <span
            aria-hidden="true"
            className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
          >
            <PackageIcon className="size-6" strokeWidth={2} />
          </span>
          <p className="type-section-title text-ink">No parcels in this batch yet</p>
          <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
            {batch.status === "collecting"
              ? "Add ordered China orders to group them into this shipment, or mark it sent without any."
              : batch.editable
                ? "No China orders are linked to this batch yet."
                : "No China orders were linked to this batch."}
          </p>
          {batch.editable && (
            <Button type="button" variant="secondary" onClick={onAddParcel} className="mt-2">
              <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add parcel
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>China order</TableHead>
                  <TableHead>Items</TableHead>
                  <TableHead numeric>Total (CNY)</TableHead>
                  <TableHead numeric>Weight (kg)</TableHead>
                  {batch.editable && <TableHead numeric />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {batch.parcels.map((parcel) => {
                  const firstItem = parcel.itemsSummary[0];
                  const extraItems = Math.max(0, parcel.itemCount - 1);
                  const isEditingWeight = editingParcelId === parcel.id;
                  const isRemoving =
                    removeParcelMutation.isPending &&
                    removeParcelMutation.variables.parcelId === parcel.id;

                  return (
                    <TableRow key={parcel.id}>
                      <TableCell className="min-w-44 whitespace-normal wrap-anywhere">
                        <div className="flex flex-col gap-1">
                          <Link
                            to="/buying/orders/$id"
                            params={{ id: String(parcel.chinaOrderId) }}
                            className="type-label break-all text-ink no-underline hover:text-primary"
                          >
                            {parcel.platformOrderNo}
                          </Link>
                          <span className="type-caption text-ink-muted">
                            {formatChinaPlatform(parcel.platform)} ·{" "}
                            {formatChinaOrderDate(parcel.orderedOn)}
                          </span>
                          {parcel.trackingNumbers[0] && (
                            <span className="type-caption text-ink-muted tabular-nums">
                              {parcel.trackingNumbers[0].trackingNo}
                              {parcel.trackingNumbers.length > 1
                                ? ` (+${formatCount(parcel.trackingNumbers.length - 1)})`
                                : ""}
                            </span>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="min-w-44 whitespace-normal wrap-anywhere">
                        {firstItem ? (
                          <div className="flex flex-col gap-1">
                            <span className="line-clamp-2 type-body-sm text-ink">
                              {firstItem.productName}
                              {firstItem.variantLabel ? ` (${firstItem.variantLabel})` : ""} ×{" "}
                              {formatCount(firstItem.quantity)}
                            </span>
                            <span className="type-caption text-ink-muted tabular-nums">
                              {extraItems > 0
                                ? `+${formatCount(extraItems)} more · ${formatCount(parcel.totalQuantity)} units`
                                : `${formatCount(parcel.totalQuantity)} ${parcel.totalQuantity === 1 ? "unit" : "units"}`}
                            </span>
                          </div>
                        ) : (
                          <span className="type-caption text-ink-muted tabular-nums">
                            {formatCount(parcel.totalQuantity)} units
                          </span>
                        )}
                      </TableCell>
                      <TableCell numeric className="text-ink-muted">
                        {formatCny(parcel.totalCny)}
                      </TableCell>
                      <TableCell numeric>
                        {isEditingWeight ? (
                          <div className="inline-flex flex-col items-end gap-1">
                            <div className="flex items-center gap-1">
                              <Input
                                ref={desktopWeightRef}
                                aria-label={`Weight in kg for ${parcel.platformOrderNo}`}
                                inputMode="decimal"
                                value={weightInput}
                                placeholder="kg"
                                aria-invalid={!!weightError}
                                onChange={(event) => {
                                  setWeightInput(event.target.value);
                                  if (weightError) setWeightError(null);
                                }}
                                onKeyDown={(event) => {
                                  if (event.key === "Enter") {
                                    event.preventDefault();
                                    saveWeight(parcel.id);
                                  } else if (event.key === "Escape") {
                                    setEditingParcelId(null);
                                    setWeightError(null);
                                  }
                                }}
                                className="h-control-sm w-24 text-right tabular-nums"
                              />
                              <Button
                                type="button"
                                size="icon-sm"
                                aria-label={`Save weight for ${parcel.platformOrderNo}`}
                                disabled={updateParcelMutation.isPending}
                                onClick={() => saveWeight(parcel.id)}
                              >
                                <CheckIcon className="size-4" strokeWidth={2} />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Cancel weight edit"
                                disabled={updateParcelMutation.isPending}
                                onClick={() => {
                                  setEditingParcelId(null);
                                  setWeightError(null);
                                }}
                              >
                                <XIcon className="size-4" strokeWidth={2} />
                              </Button>
                            </div>
                            {weightError && (
                              <span className="type-caption text-danger">{weightError}</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-ink">{parcel.weightKg ?? "—"}</span>
                        )}
                      </TableCell>
                      {batch.editable && (
                        <TableCell numeric>
                          <div className="inline-flex items-center justify-end gap-1">
                            {!isEditingWeight && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Edit weight for ${parcel.platformOrderNo}`}
                                onClick={() => startWeightEdit(parcel)}
                              >
                                <PencilIcon className="size-4" strokeWidth={2} />
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Remove ${parcel.platformOrderNo} from batch`}
                              disabled={isRemoving}
                              onClick={() => setConfirmRemove(parcel)}
                              className="text-ink-muted hover:text-danger"
                            >
                              <Trash2Icon className="size-4" strokeWidth={2} />
                            </Button>
                          </div>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <ul className="divide-y divide-line md:hidden">
            {batch.parcels.map((parcel) => {
              const firstItem = parcel.itemsSummary[0];
              const isEditingWeight = editingParcelId === parcel.id;
              const isRemoving =
                removeParcelMutation.isPending &&
                removeParcelMutation.variables.parcelId === parcel.id;

              return (
                <li key={parcel.id} className="flex flex-col gap-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link
                        to="/buying/orders/$id"
                        params={{ id: String(parcel.chinaOrderId) }}
                        className="type-label break-all text-ink no-underline hover:text-primary"
                      >
                        {parcel.platformOrderNo}
                      </Link>
                      <p className="type-caption text-ink-muted">
                        {formatChinaPlatform(parcel.platform)} ·{" "}
                        {formatChinaOrderDate(parcel.orderedOn)}
                      </p>
                    </div>
                    <span className="shrink-0 type-label text-ink tabular-nums">
                      {formatCny(parcel.totalCny)}
                    </span>
                  </div>

                  {firstItem && (
                    <p className="line-clamp-2 type-body-sm wrap-anywhere text-ink">
                      {firstItem.productName}
                      {firstItem.variantLabel ? ` (${firstItem.variantLabel})` : ""} ×{" "}
                      {formatCount(firstItem.quantity)}
                    </p>
                  )}

                  {isEditingWeight ? (
                    <div className="flex flex-col gap-2 pt-1">
                      <div className="flex items-center gap-2">
                        <Input
                          ref={mobileWeightRef}
                          aria-label={`Weight in kg for ${parcel.platformOrderNo}`}
                          inputMode="decimal"
                          placeholder="Weight in kg"
                          value={weightInput}
                          aria-invalid={!!weightError}
                          onChange={(event) => {
                            setWeightInput(event.target.value);
                            if (weightError) setWeightError(null);
                          }}
                        />
                        <Button
                          type="button"
                          size="sm"
                          disabled={updateParcelMutation.isPending}
                          onClick={() => saveWeight(parcel.id)}
                        >
                          Save
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setEditingParcelId(null);
                            setWeightError(null);
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                      {weightError && (
                        <span className="type-caption text-danger">{weightError}</span>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="type-caption text-ink-muted tabular-nums">
                        Weight: {parcel.weightKg ? `${parcel.weightKg} kg` : "—"}
                      </span>
                      {batch.editable && (
                        <div className="flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => startWeightEdit(parcel)}
                          >
                            Edit weight
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={isRemoving}
                            onClick={() => setConfirmRemove(parcel)}
                            className="text-danger hover:text-danger"
                          >
                            Remove
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {batch.editable && (
        <CardFooter className="justify-start">
          <p className="type-body-sm text-pretty text-ink-muted">
            Removing a parcel takes it out of this batch while its China order stays ordered.
          </p>
        </CardFooter>
      )}

      <Dialog
        open={confirmRemove !== null}
        onOpenChange={(next, eventDetails) => {
          if (!next && isRemovingAny) {
            eventDetails?.cancel();
            return;
          }
          if (!next) setConfirmRemove(null);
        }}
      >
        <DialogContent role="alertdialog" showCloseButton={!isRemovingAny}>
          <DialogHeader>
            <DialogTitle>Remove parcel from batch?</DialogTitle>
            <DialogDescription>
              {confirmRemove && (
                <>
                  China order{" "}
                  <span className="font-semibold text-ink tabular-nums">
                    {confirmRemove.platformOrderNo}
                  </span>{" "}
                  will be removed from {batch.batchCode}. The order stays ordered.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isRemovingAny}
              onClick={() => setConfirmRemove(null)}
            >
              Keep
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={isRemovingAny || confirmRemove === null}
              aria-busy={isRemovingAny}
              onClick={() => {
                if (!confirmRemove) return;
                removeParcelMutation.mutate({ id: batch.id, parcelId: confirmRemove.id });
              }}
            >
              {isRemovingAny ? "Removing…" : "Remove parcel"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function BatchDetailsCard({ batch }: { batch: BatchDetail }) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const canEditSentOn = batch.status === "sent";
  const today = todayPhnomPenhIso();

  const form = useForm<EditBatchFormValues>({
    resolver: zodResolver(editBatchSchema),
    defaultValues: {
      feeBasis: batch.feeBasis,
      forwarderTracking: batch.forwarderTracking ?? "",
      totalWeightKg: batch.totalWeightKg ?? "",
      sentOn: batch.sentOn ?? "",
      note: batch.note ?? "",
    },
  });

  // Show what changed on the server, but keep what the admin typed and hasn't saved yet.
  useEffect(() => {
    form.reset(
      {
        feeBasis: batch.feeBasis,
        forwarderTracking: batch.forwarderTracking ?? "",
        totalWeightKg: batch.totalWeightKg ?? "",
        sentOn: batch.sentOn ?? "",
        note: batch.note ?? "",
      },
      { keepDirtyValues: true },
    );
    setSummary({});
  }, [
    batch.feeBasis,
    batch.forwarderTracking,
    batch.totalWeightKg,
    batch.sentOn,
    batch.note,
    form,
  ]);

  const updateMutation = useUpdateBatch({
    mutation: {
      onSuccess: async (updated) => {
        form.reset({
          feeBasis: updated.feeBasis,
          forwarderTracking: updated.forwarderTracking ?? "",
          totalWeightKg: updated.totalWeightKg ?? "",
          sentOn: updated.sentOn ?? "",
          note: updated.note ?? "",
        });
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batch.id) }),
          queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() }),
        ]);
        toast.success("Batch details saved.");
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

  const { errors, isDirty } = form.formState;

  const submitDetails = form.handleSubmit((values) => {
    setSummary({});
    const tracking = values.forwarderTracking?.trim() ?? "";
    const weight = values.totalWeightKg?.trim() ?? "";
    const sentOn = values.sentOn?.trim() ?? "";
    const note = values.note?.trim() ?? "";
    if (canEditSentOn && !sentOn) {
      form.setError("sentOn", {
        type: "manual",
        message: "Enter the date the forwarder sent this batch.",
      });
      return;
    }
    updateMutation.mutate({
      id: batch.id,
      data: {
        feeBasis: values.feeBasis as FeeBasis,
        forwarderTracking: tracking.length > 0 ? tracking : null,
        totalWeightKg: weight.length > 0 ? weight : null,
        ...(canEditSentOn ? { sentOn } : {}),
        note: note.length > 0 ? note : null,
      },
    });
  });

  if (!batch.editable) {
    return (
      <Card>
        <CardHeader className="border-b border-line py-4">
          <CardTitle>Batch details</CardTitle>
        </CardHeader>
        <CardContent className="py-4">
          <dl className="flex flex-col gap-3 type-body-sm">
            <div className="flex flex-col gap-1">
              <dt className="type-caption text-ink-muted">Forwarder</dt>
              <dd className="wrap-anywhere text-ink">
                {batch.forwarderName} · {formatFeeBasisPhrase(batch.feeBasis)}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="type-caption text-ink-muted">Forwarder tracking</dt>
              <dd className="break-all text-ink tabular-nums">{batch.forwarderTracking ?? "—"}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="type-caption text-ink-muted">Total weight</dt>
              <dd className="text-ink tabular-nums">
                {batch.totalWeightKg ? `${batch.totalWeightKg} kg` : "—"}
              </dd>
            </div>
            {batch.note && (
              <div className="flex flex-col gap-1">
                <dt className="type-caption text-ink-muted">Note</dt>
                <dd className="whitespace-pre-wrap wrap-anywhere text-ink">{batch.note}</dd>
              </div>
            )}
          </dl>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="border-b border-line py-4">
        <CardTitle>Batch details</CardTitle>
      </CardHeader>
      <form noValidate onSubmit={submitDetails}>
        <CardContent className="flex flex-col gap-5 py-4">
          <ErrorSummary {...summary} />

          <FieldGroup>
            <Field data-invalid={!!errors.feeBasis}>
              <FieldLabel id="edit-batch-fee-basis-label">Charges by</FieldLabel>
              <Controller
                control={form.control}
                name="feeBasis"
                render={({ field }) => (
                  <SegmentedControl
                    id={inputIds.feeBasis}
                    options={FEE_BASIS_OPTIONS}
                    labelledBy="edit-batch-fee-basis-label"
                    value={field.value}
                    onChange={field.onChange}
                  />
                )}
              />
              <FieldError errors={[errors.feeBasis]} />
            </Field>

            <Field data-invalid={!!errors.forwarderTracking}>
              <FieldLabel htmlFor={inputIds.forwarderTracking}>
                Forwarder tracking (Optional)
              </FieldLabel>
              <Input
                id={inputIds.forwarderTracking}
                placeholder="Code from the forwarder app"
                aria-invalid={!!errors.forwarderTracking}
                {...form.register("forwarderTracking")}
              />
              <FieldError errors={[errors.forwarderTracking]} />
            </Field>

            <Field data-invalid={!!errors.totalWeightKg}>
              <FieldLabel htmlFor={inputIds.totalWeightKg}>
                Total weight in kg (Optional)
              </FieldLabel>
              <Input
                id={inputIds.totalWeightKg}
                inputMode="decimal"
                placeholder="e.g. 4.250"
                aria-invalid={!!errors.totalWeightKg}
                {...form.register("totalWeightKg")}
              />
              <FieldDescription>Information only; parcel weights split the fee.</FieldDescription>
              <FieldError errors={[errors.totalWeightKg]} />
            </Field>

            {canEditSentOn && (
              <Field data-invalid={!!errors.sentOn}>
                <FieldLabel htmlFor={inputIds.sentOn}>Sent date</FieldLabel>
                <Input
                  id={inputIds.sentOn}
                  type="date"
                  max={today}
                  aria-invalid={!!errors.sentOn}
                  {...form.register("sentOn")}
                />
                <FieldDescription>
                  You can correct this date until the first box arrives.
                </FieldDescription>
                <FieldError errors={[errors.sentOn]} />
              </Field>
            )}

            <Field data-invalid={!!errors.note}>
              <FieldLabel htmlFor={inputIds.note}>Note (Optional)</FieldLabel>
              <Textarea
                id={inputIds.note}
                rows={3}
                placeholder="Notes about this shipment"
                aria-invalid={!!errors.note}
                {...form.register("note")}
              />
              <FieldError errors={[errors.note]} />
            </Field>
          </FieldGroup>
        </CardContent>

        <CardFooter className="justify-end">
          <Button
            type="submit"
            variant="secondary"
            disabled={!isDirty || updateMutation.isPending}
            aria-busy={updateMutation.isPending}
          >
            {updateMutation.isPending ? "Saving…" : "Save details"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
