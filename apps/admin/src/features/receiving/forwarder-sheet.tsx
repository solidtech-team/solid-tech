import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListForwardersQueryKey,
  problemNotice,
  useArchiveForwarder,
  useCreateForwarder,
  useUpdateForwarder,
  type FeeBasis,
  type FormFieldError,
  type Forwarder,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { CreateForwarderRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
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
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { SegmentedControl } from "@/components/segmented-control";
import { FEE_BASIS_OPTIONS } from "@/features/receiving/batch-labels";

const forwarderFormSchema = CreateForwarderRequest.extend({
  name: z
    .string()
    .trim()
    .min(1, "Enter a forwarder name.")
    .max(50, "Enter a name of up to 50 characters."),
  note: z.string().max(1000, "Enter a note of up to 1,000 characters.").nullable().optional(),
});

type ForwarderFormValues = z.infer<typeof forwarderFormSchema>;

const inputIds: Record<string, string> = {
  name: "forwarder-name",
  feeBasis: "forwarder-fee-basis",
  note: "forwarder-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

/** 520px side sheet for adding, editing and archiving a forwarder (admin only). */
export function ForwarderSheet({
  open,
  onOpenChange,
  editingForwarder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingForwarder: Forwarder | null;
}) {
  const queryClient = useQueryClient();
  const isEditing = editingForwarder != null;
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<ForwarderFormValues>({
    resolver: zodResolver(forwarderFormSchema),
    defaultValues: {
      name: "",
      feeBasis: "weight",
      note: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        name: editingForwarder?.name ?? "",
        feeBasis: editingForwarder?.feeBasis ?? "weight",
        note: editingForwarder?.note ?? "",
      });
      setSummary({});
      setConfirmArchiveOpen(false);
    }
  }, [open, editingForwarder, form]);

  const handleMutationError = (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const createMutation = useCreateForwarder({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListForwardersQueryKey() });
        onOpenChange(false);
      },
      onError: handleMutationError,
    },
  });

  const updateMutation = useUpdateForwarder({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListForwardersQueryKey() });
        onOpenChange(false);
      },
      onError: handleMutationError,
    },
  });

  const archiveMutation = useArchiveForwarder({
    mutation: {
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: getListForwardersQueryKey() });
        setConfirmArchiveOpen(false);
        onOpenChange(false);
      },
      onError: (error) => {
        setConfirmArchiveOpen(false);
        toastNotice(problemNotice(error));
      },
    },
  });

  const isPending =
    createMutation.isPending || updateMutation.isPending || archiveMutation.isPending;

  const handleSheetOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleArchiveDialogOpenChange = (
    nextOpen: boolean,
    eventDetails?: { cancel: () => void },
  ) => {
    if (!nextOpen && archiveMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    setConfirmArchiveOpen(nextOpen);
  };
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    const trimmedNote = values.note?.trim() ?? "";
    const payload = {
      name: values.name.trim(),
      feeBasis: values.feeBasis as FeeBasis,
      note: trimmedNote.length > 0 ? trimmedNote : null,
    };
    if (editingForwarder) {
      updateMutation.mutate({ id: editingForwarder.id, data: payload });
    } else {
      createMutation.mutate({ data: payload });
    }
  });

  return (
    <>
      <Sheet open={open} onOpenChange={handleSheetOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle className="wrap-anywhere">
              {isEditing ? `Edit ${editingForwarder.name}` : "Add forwarder"}
            </SheetTitle>
          </SheetHeader>

          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
              <form
                id="forwarder-form"
                noValidate
                onSubmit={submitForm}
                className="flex flex-col gap-6"
              >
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

                <FieldGroup>
                  <Field data-invalid={!!errors.name}>
                    <FieldLabel htmlFor={inputIds.name}>Name</FieldLabel>
                    <Input
                      id={inputIds.name}
                      placeholder="LODA"
                      aria-invalid={!!errors.name}
                      {...form.register("name")}
                    />
                    <FieldError errors={[errors.name]} />
                  </Field>

                  <Field data-invalid={!!errors.feeBasis}>
                    <FieldLabel id="forwarder-fee-basis-label">Charges by</FieldLabel>
                    <Controller
                      control={form.control}
                      name="feeBasis"
                      render={({ field }) => (
                        <SegmentedControl
                          id={inputIds.feeBasis}
                          options={FEE_BASIS_OPTIONS}
                          labelledBy="forwarder-fee-basis-label"
                          value={field.value}
                          onChange={field.onChange}
                        />
                      )}
                    />
                    <FieldDescription>
                      Pre-fills each new batch. You can still change it per batch.
                    </FieldDescription>
                    <FieldError errors={[errors.feeBasis]} />
                  </Field>

                  <Field data-invalid={!!errors.note}>
                    <FieldLabel htmlFor={inputIds.note}>Note (Optional)</FieldLabel>
                    <Textarea
                      id={inputIds.note}
                      rows={3}
                      placeholder="Warehouse address, contact or typical rate"
                      aria-invalid={!!errors.note}
                      {...form.register("note")}
                    />
                    <FieldError errors={[errors.note]} />
                  </Field>
                </FieldGroup>
              </form>

              {isEditing && editingForwarder.isActive && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
                  <div className="flex min-w-0 flex-col gap-1">
                    <span className="type-label text-ink">Archive forwarder</span>
                    <span className="type-body-sm text-ink-muted">
                      Hides it from new batches while keeping existing batches intact.
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={isPending}
                    onClick={() => setConfirmArchiveOpen(true)}
                  >
                    Archive
                  </Button>
                </div>
              )}
            </div>

            <SheetFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="forwarder-form"
                disabled={isPending}
                aria-busy={createMutation.isPending || updateMutation.isPending}
              >
                {createMutation.isPending || updateMutation.isPending
                  ? "Saving…"
                  : isEditing
                    ? "Save changes"
                    : "Add forwarder"}
              </Button>
            </SheetFooter>
          </div>
        </SheetContent>
      </Sheet>

      {editingForwarder && (
        <Dialog open={confirmArchiveOpen} onOpenChange={handleArchiveDialogOpenChange}>
          <DialogContent role="alertdialog">
            <DialogHeader>
              <DialogTitle className="wrap-anywhere">Archive {editingForwarder.name}?</DialogTitle>
            </DialogHeader>
            <ul className="list-disc space-y-2 pl-5 type-body-sm text-pretty wrap-anywhere text-ink-muted">
              <li>{editingForwarder.name} won&apos;t appear when creating new batches.</li>
              <li>Existing batches keep {editingForwarder.name} in their history.</li>
              <li>You can unarchive it later from this list.</li>
            </ul>
            <DialogFooter>
              <DialogClose
                render={
                  <Button type="button" variant="secondary" disabled={archiveMutation.isPending} />
                }
              >
                Cancel
              </DialogClose>
              <Button
                type="button"
                variant="danger"
                disabled={archiveMutation.isPending}
                aria-busy={archiveMutation.isPending}
                onClick={() => archiveMutation.mutate({ id: editingForwarder.id })}
              >
                {archiveMutation.isPending ? "Archiving…" : "Archive forwarder"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
