import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetBatchQueryKey,
  getListBatchesQueryKey,
  problemNotice,
  useSendBatch,
  type BatchDetail,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangleIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm, type FieldErrors } from "react-hook-form";
import * as z from "zod";
import { todayPhnomPenhIso } from "@/features/receiving/batch-labels";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const sendBatchSchema = z.object({
  sentOn: z
    .string()
    .trim()
    .min(1, "Enter the date the forwarder sent this batch.")
    .regex(DATE_PATTERN, "Enter a valid date.")
    .refine((value) => value <= todayPhnomPenhIso(), "Sent date can't be in the future."),
});

type SendBatchFormValues = z.infer<typeof sendBatchSchema>;

const inputIds: Record<string, string> = {
  sentOn: "send-batch-date",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

/** 480px dialog for marking a collecting batch as sent with a date (business-flow, step 4). */
export function SendBatchDialog({
  batch,
  open,
  onOpenChange,
}: {
  batch: BatchDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const today = todayPhnomPenhIso();

  const form = useForm<SendBatchFormValues>({
    resolver: zodResolver(sendBatchSchema),
    defaultValues: { sentOn: today },
  });

  useEffect(() => {
    if (open) {
      form.reset({ sentOn: todayPhnomPenhIso() });
      setSummary({});
    }
  }, [open, form]);

  const sendMutation = useSendBatch({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batch.id) }),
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

  const onValid = (values: SendBatchFormValues) => {
    setSummary({});
    sendMutation.mutate({ id: batch.id, data: { sentOn: values.sentOn.trim() } });
  };

  const onInvalid = (formErrors: FieldErrors<SendBatchFormValues>) => {
    const items: ErrorSummaryItem[] = [];
    for (const [name, err] of Object.entries(formErrors)) {
      if (err?.message) {
        items.push({ id: inputIds[name], message: String(err.message) });
      }
    }
    setSummary({ items });
  };

  const submitForm = form.handleSubmit(onValid, onInvalid);
  const { errors } = form.formState;

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && sendMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!sendMutation.isPending}>
        <DialogHeader>
          <DialogTitle>Mark {batch.batchCode} as sent?</DialogTitle>
        </DialogHeader>

        <form noValidate onSubmit={submitForm} className="flex flex-col gap-4">
          <ErrorSummary {...summary}>
            {summary.notice?.kind === "offline" && (
              <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
                Try again
              </Button>
            )}
          </ErrorSummary>

          {batch.parcels.length === 0 && (
            <Callout tone="warning">
              <AlertTriangleIcon strokeWidth={2} aria-hidden="true" />
              <CalloutTitle>This batch has no China orders in it.</CalloutTitle>
              <CalloutDescription>
                You can still mark it sent if it is for a late box arriving after its original batch
                was costed.
              </CalloutDescription>
            </Callout>
          )}

          <p className="type-body-sm text-pretty wrap-anywhere text-ink-muted">
            Once marked sent, staff will see {batch.batchCode} ({batch.forwarderName}) in receiving
            so they can record arriving boxes.
          </p>

          <Field data-invalid={!!errors.sentOn}>
            <FieldLabel htmlFor={inputIds.sentOn}>Sent date</FieldLabel>
            <Input
              id={inputIds.sentOn}
              type="date"
              max={today}
              disabled={sendMutation.isPending}
              aria-invalid={!!errors.sentOn}
              {...form.register("sentOn")}
            />
            <FieldDescription>
              When the forwarder dispatched this batch from China.
            </FieldDescription>
            <FieldError errors={[errors.sentOn]} />
          </Field>

          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="secondary" disabled={sendMutation.isPending} />
              }
            >
              Cancel
            </DialogClose>
            <Button
              type="submit"
              disabled={sendMutation.isPending}
              aria-busy={sendMutation.isPending}
            >
              {sendMutation.isPending ? "Saving…" : "Mark sent"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
