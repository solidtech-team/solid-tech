import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetChinaOrderQueryKey,
  getListChinaOrdersQueryKey,
  problemNotice,
  useAddChinaTrackingNumber,
  useRemoveChinaTrackingNumber,
  type ChinaOrderDetail,
  type ChinaOrderTrackingNumber,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { AddChinaTrackingNumberRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@solid-tech/ui/components/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon, CopyIcon, PlusIcon, Trash2Icon, TruckIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import * as z from "zod";

const trackingFormSchema = AddChinaTrackingNumberRequest.pick({ carrier: true }).extend({
  carrier: z.string().max(50, "Enter a courier name of up to 50 characters."),
  trackingNo: z
    .string()
    .trim()
    .min(1, "Enter the tracking number.")
    .max(64, "Enter a tracking number of up to 64 characters."),
});

type TrackingFormValues = z.infer<typeof trackingFormSchema>;

const inputIds: Record<string, string> = {
  carrier: "china-tracking-carrier",
  trackingNo: "china-tracking-no",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

/** Tracking numbers card on the China order detail screen (supports multiple packages). */
export function ChinaTrackingSection({ order }: { order: ChinaOrderDetail }) {
  const queryClient = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<ChinaOrderTrackingNumber | null>(null);

  const removeMutation = useRemoveChinaTrackingNumber({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetChinaOrderQueryKey(order.id) });
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        setConfirmRemove(null);
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const isRemoving = removeMutation.isPending;

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle>China tracking numbers</CardTitle>
          {order.editable && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setDialogOpen(true)}>
              <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add tracking
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {order.trackingNumbers.length === 0 ? (
            <div className="flex items-center gap-3 rounded-md bg-surface-sunken px-4 py-3 text-ink-muted">
              <TruckIcon className="size-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <p className="type-body-sm">
                No tracking numbers yet. Add one when the store ships to the forwarder.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {order.trackingNumbers.map((tracking) => (
                <TrackingRow
                  key={tracking.id}
                  tracking={tracking}
                  editable={order.editable}
                  removing={isRemoving && confirmRemove?.id === tracking.id}
                  onRemove={() => setConfirmRemove(tracking)}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <AddTrackingDialog orderId={order.id} open={dialogOpen} onOpenChange={setDialogOpen} />

      <Dialog
        open={confirmRemove !== null}
        onOpenChange={(next) => {
          if (!next && isRemoving) return;
          if (!next) setConfirmRemove(null);
        }}
      >
        <DialogContent role="alertdialog" showCloseButton={!isRemoving}>
          <DialogHeader>
            <DialogTitle>Remove tracking number?</DialogTitle>
            <DialogDescription>
              {confirmRemove && (
                <>
                  Tracking number{" "}
                  <span className="font-semibold text-ink tabular-nums">
                    {confirmRemove.trackingNo}
                  </span>{" "}
                  will be removed from this order.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isRemoving}
              onClick={() => setConfirmRemove(null)}
            >
              Keep
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={isRemoving || confirmRemove === null}
              onClick={() => {
                if (!confirmRemove) return;
                removeMutation.mutate({ id: order.id, trackingId: confirmRemove.id });
              }}
            >
              {isRemoving ? "Removing…" : "Remove tracking"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function TrackingRow({
  tracking,
  editable,
  removing,
  onRemove,
}: {
  tracking: ChinaOrderTrackingNumber;
  editable: boolean;
  removing: boolean;
  onRemove: () => void;
}) {
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (copyTimer.current !== undefined) {
        window.clearTimeout(copyTimer.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!navigator.clipboard?.writeText) {
      setCopyStatus("failed");
      return;
    }
    try {
      await navigator.clipboard.writeText(tracking.trackingNo);
      setCopyStatus("copied");
      if (copyTimer.current !== undefined) {
        window.clearTimeout(copyTimer.current);
      }
      copyTimer.current = window.setTimeout(() => setCopyStatus("idle"), 2000);
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <li className="flex flex-col gap-2 rounded-md bg-surface-sunken px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="type-label break-all text-ink tabular-nums">{tracking.trackingNo}</p>
          {tracking.carrier && (
            <p className="type-caption wrap-anywhere text-ink-muted">{tracking.carrier}</p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
            {copyStatus === "copied" ? (
              <CheckIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            ) : (
              <CopyIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            )}
            <span aria-live="polite">{copyStatus === "copied" ? "Copied" : "Copy"}</span>
          </Button>
          {editable && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove tracking number ${tracking.trackingNo}`}
              disabled={removing}
              onClick={onRemove}
              className="text-danger hover:text-danger"
            >
              <Trash2Icon strokeWidth={2} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      {copyStatus === "failed" && (
        <p className="type-caption text-ink-muted">
          Couldn&apos;t copy automatically. Select the text above and copy it by hand.
        </p>
      )}
    </li>
  );
}

function AddTrackingDialog({
  orderId,
  open,
  onOpenChange,
}: {
  orderId: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<TrackingFormValues>({
    resolver: zodResolver(trackingFormSchema),
    defaultValues: { carrier: "", trackingNo: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({ carrier: "", trackingNo: "" });
      setSummary({});
    }
  }, [open, form]);

  const addMutation = useAddChinaTrackingNumber({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetChinaOrderQueryKey(orderId) });
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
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

  const isSubmitting = addMutation.isPending;

  const onSubmit = (values: TrackingFormValues) => {
    setSummary({});
    const cleanCarrier = values.carrier.trim();
    addMutation.mutate({
      id: orderId,
      data: {
        carrier: cleanCarrier.length > 0 ? cleanCarrier : null,
        trackingNo: values.trackingNo.trim(),
      },
    });
  };

  const onInvalid = (errors: FieldErrors<TrackingFormValues>) => {
    const items: ErrorSummaryItem[] = [];
    for (const [name, err] of Object.entries(errors)) {
      if (err?.message) {
        items.push({ id: inputIds[name], message: String(err.message) });
      }
    }
    setSummary({ items });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next && isSubmitting ? undefined : onOpenChange(next))}
    >
      <DialogContent showCloseButton={!isSubmitting}>
        <DialogHeader>
          <DialogTitle>Add China tracking number</DialogTitle>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-5">
          {(summary.items?.length || summary.notice) && (
            <ErrorSummary items={summary.items} notice={summary.notice} />
          )}

          <FieldGroup>
            <Field data-invalid={form.formState.errors.trackingNo ? "true" : undefined}>
              <FieldLabel htmlFor={inputIds.trackingNo}>Tracking number</FieldLabel>
              <Input
                id={inputIds.trackingNo}
                placeholder="79166443178815"
                maxLength={64}
                aria-invalid={form.formState.errors.trackingNo ? "true" : undefined}
                disabled={isSubmitting}
                {...form.register("trackingNo")}
              />
              <FieldError>{form.formState.errors.trackingNo?.message}</FieldError>
            </Field>

            <Field data-invalid={form.formState.errors.carrier ? "true" : undefined}>
              <FieldLabel htmlFor={inputIds.carrier}>China courier (Optional)</FieldLabel>
              <Input
                id={inputIds.carrier}
                placeholder="ZTO Express"
                maxLength={50}
                aria-invalid={form.formState.errors.carrier ? "true" : undefined}
                disabled={isSubmitting}
                {...form.register("carrier")}
              />
              <FieldError>{form.formState.errors.carrier?.message}</FieldError>
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Add tracking"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
