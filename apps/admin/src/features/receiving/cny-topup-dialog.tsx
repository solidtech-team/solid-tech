import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListChinaOrdersQueryKey,
  getListCnyTopupsQueryKey,
  problemNotice,
  problemOf,
  useCreateCnyTopup,
  useUpdateCnyTopup,
  type CnyTopup,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { CreateCnyTopupRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldError, FieldGroup, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";

const USD_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
const CNY_PATTERN = /^\d{1,10}(\.\d{1,2})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isPositiveDecimal(value: string): boolean {
  return /[1-9]/.test(value);
}

function todayLocalIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const cnyTopupFormSchema = CreateCnyTopupRequest.pick({ note: true }).extend({
  toppedUpOn: z.string().trim().min(1, "Enter a date.").regex(DATE_PATTERN, "Enter a valid date."),
  usdAmount: z
    .string()
    .trim()
    .min(1, "Enter a USD amount.")
    .regex(USD_PATTERN, "Enter a USD amount with up to 2 decimal places.")
    .refine(isPositiveDecimal, "Enter a USD amount above 0."),
  cnyAmount: z
    .string()
    .trim()
    .min(1, "Enter a CNY amount.")
    .regex(CNY_PATTERN, "Enter a CNY amount with up to 2 decimal places.")
    .refine(isPositiveDecimal, "Enter a CNY amount above 0."),
  note: z.string().max(1000, "Enter a note of up to 1,000 characters."),
});

type CnyTopupFormValues = z.infer<typeof cnyTopupFormSchema>;

const inputIds: Record<string, string> = {
  toppedUpOn: "cny-topup-date",
  usdAmount: "cny-topup-usd",
  cnyAmount: "cny-topup-cny",
  note: "cny-topup-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function CnyTopupDialog({
  open,
  onOpenChange,
  topup,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  topup?: CnyTopup | null;
  onSaved?: () => void;
}) {
  const isEditing = Boolean(topup);
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<CnyTopupFormValues>({
    resolver: zodResolver(cnyTopupFormSchema),
    defaultValues: {
      toppedUpOn: todayLocalIso(),
      usdAmount: "",
      cnyAmount: "",
      note: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        toppedUpOn: topup?.toppedUpOn ?? todayLocalIso(),
        usdAmount: topup?.usdAmount ?? "",
        cnyAmount: topup?.cnyAmount ?? "",
        note: topup?.note ?? "",
      });
      setSummary({});
    }
  }, [open, topup, form]);

  const handleMutationError = (error: unknown) => {
    if (problemOf(error)?.code === "CNY_TOPUP_LOCKED") {
      void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
    }
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const createMutation = useCreateCnyTopup({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        onSaved?.();
        onOpenChange(false);
      },
      onError: handleMutationError,
    },
  });

  const updateMutation = useUpdateCnyTopup({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        onSaved?.();
        onOpenChange(false);
      },
      onError: handleMutationError,
    },
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const handleOpenChange = (next: boolean) => {
    if (!next && isSubmitting) return;
    onOpenChange(next);
  };

  const onSubmit = (values: CnyTopupFormValues) => {
    setSummary({});
    const cleanNote = values.note.trim();
    const payload = {
      toppedUpOn: values.toppedUpOn.trim(),
      usdAmount: values.usdAmount.trim(),
      cnyAmount: values.cnyAmount.trim(),
      note: cleanNote.length > 0 ? cleanNote : null,
    };
    if (topup) {
      updateMutation.mutate({ id: topup.id, data: payload });
    } else {
      createMutation.mutate({ data: payload });
    }
  };

  const onInvalid = () => {
    const items: ErrorSummaryItem[] = [];
    for (const [name, err] of Object.entries(form.formState.errors)) {
      if (err?.message) {
        items.push({ id: inputIds[name], message: String(err.message) });
      }
    }
    setSummary({ items });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showCloseButton={!isSubmitting}>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit CNY top-up" : "Add CNY top-up"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-5">
          {(summary.items?.length || summary.notice) && (
            <ErrorSummary items={summary.items} notice={summary.notice} />
          )}

          <FieldGroup>
            <Field data-invalid={form.formState.errors.toppedUpOn ? "true" : undefined}>
              <FieldLabel htmlFor={inputIds.toppedUpOn}>Date</FieldLabel>
              <Input
                id={inputIds.toppedUpOn}
                type="date"
                aria-invalid={form.formState.errors.toppedUpOn ? "true" : undefined}
                disabled={isSubmitting}
                {...form.register("toppedUpOn")}
              />
              <FieldError>{form.formState.errors.toppedUpOn?.message}</FieldError>
            </Field>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field data-invalid={form.formState.errors.usdAmount ? "true" : undefined}>
                <FieldLabel htmlFor={inputIds.usdAmount}>USD exchanged</FieldLabel>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 type-body text-ink-muted"
                  >
                    $
                  </span>
                  <Input
                    id={inputIds.usdAmount}
                    inputMode="decimal"
                    placeholder="500.00"
                    className="pl-8 text-right tabular-nums"
                    aria-invalid={form.formState.errors.usdAmount ? "true" : undefined}
                    disabled={isSubmitting}
                    {...form.register("usdAmount")}
                  />
                </div>
                <FieldError>{form.formState.errors.usdAmount?.message}</FieldError>
              </Field>

              <Field data-invalid={form.formState.errors.cnyAmount ? "true" : undefined}>
                <FieldLabel htmlFor={inputIds.cnyAmount}>CNY received</FieldLabel>
                <div className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 type-body text-ink-muted"
                  >
                    ¥
                  </span>
                  <Input
                    id={inputIds.cnyAmount}
                    inputMode="decimal"
                    placeholder="3280.00"
                    className="pl-8 text-right tabular-nums"
                    aria-invalid={form.formState.errors.cnyAmount ? "true" : undefined}
                    disabled={isSubmitting}
                    {...form.register("cnyAmount")}
                  />
                </div>
                <FieldError>{form.formState.errors.cnyAmount?.message}</FieldError>
              </Field>
            </div>

            <Field data-invalid={form.formState.errors.note ? "true" : undefined}>
              <FieldLabel htmlFor={inputIds.note}>Note (Optional)</FieldLabel>
              <Textarea
                id={inputIds.note}
                rows={2}
                maxLength={1000}
                placeholder="Where or how the CNY was bought"
                aria-invalid={form.formState.errors.note ? "true" : undefined}
                disabled={isSubmitting}
                {...form.register("note")}
              />
              <FieldError>{form.formState.errors.note?.message}</FieldError>
            </Field>
          </FieldGroup>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isSubmitting}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEditing ? "Save changes" : "Save top-up"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
