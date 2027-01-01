import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListBatchesQueryKey,
  problemNotice,
  useCreateBatch,
  useListForwarders,
  type FeeBasis,
  type FormFieldError,
  type Forwarder,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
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
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { Controller, useForm, type FieldErrors } from "react-hook-form";
import * as z from "zod";
import { LoadError } from "@/components/load-error";
import { SegmentedControl } from "@/components/segmented-control";
import { FEE_BASIS_OPTIONS, isPositiveWeightInput } from "@/features/receiving/batch-labels";

const createBatchFormSchema = z.object({
  forwarderId: z.string().min(1, "Pick a forwarder."),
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
  note: z.string().max(1000, "Enter a note of up to 1,000 characters.").optional(),
});

type CreateBatchFormValues = z.infer<typeof createBatchFormSchema>;

const inputIds: Record<string, string> = {
  forwarderId: "batch-forwarder",
  feeBasis: "batch-fee-basis",
  forwarderTracking: "batch-tracking",
  totalWeightKg: "batch-total-weight",
  note: "batch-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

/** 520px side sheet to create a new collecting batch (business-flow, step 4). */
export function CreateBatchSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const forwardersQuery = useListForwarders({ query: { enabled: open } });
  const activeForwarders = (forwardersQuery.data ?? []).filter((f) => f.isActive);

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isSaving) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>New batch</SheetTitle>
        </SheetHeader>

        {forwardersQuery.isError && forwardersQuery.data === undefined ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
              <LoadError
                error={forwardersQuery.error}
                isStale={false}
                isRetrying={forwardersQuery.isFetching}
                onRetry={() => void forwardersQuery.refetch()}
              />
            </div>
            <SheetFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </SheetFooter>
          </div>
        ) : forwardersQuery.isPending || !forwardersQuery.data ? (
          <div className="flex flex-1 flex-col overflow-hidden" aria-label="Loading forwarders…">
            <div className="flex flex-1 flex-col gap-4 p-6">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
            <SheetFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </SheetFooter>
          </div>
        ) : activeForwarders.length === 0 ? (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="flex flex-1 flex-col gap-3 p-6">
              {forwardersQuery.isError && (
                <LoadError
                  error={forwardersQuery.error}
                  isStale
                  isRetrying={forwardersQuery.isFetching}
                  onRetry={() => void forwardersQuery.refetch()}
                />
              )}
              <p className="type-body-sm text-pretty text-ink-muted">
                Add an active forwarder before creating a batch.
              </p>
            </div>
            <SheetFooter>
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Link
                to="/forwarders"
                onClick={() => onOpenChange(false)}
                className={buttonVariants()}
              >
                Add forwarder first
              </Link>
            </SheetFooter>
          </div>
        ) : open ? (
          <CreateBatchForm
            activeForwarders={activeForwarders}
            reloadError={
              forwardersQuery.isError ? (
                <LoadError
                  error={forwardersQuery.error}
                  isStale
                  isRetrying={forwardersQuery.isFetching}
                  onRetry={() => void forwardersQuery.refetch()}
                />
              ) : null
            }
            onSavingChange={setIsSaving}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function CreateBatchForm({
  activeForwarders,
  reloadError,
  onSavingChange,
  onClose,
}: {
  activeForwarders: Forwarder[];
  reloadError?: ReactNode;
  onSavingChange: (saving: boolean) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<CreateBatchFormValues>({
    resolver: zodResolver(createBatchFormSchema),
    defaultValues: {
      forwarderId: "",
      feeBasis: "weight",
      forwarderTracking: "",
      totalWeightKg: "",
      note: "",
    },
  });

  const createMutation = useCreateBatch({
    mutation: {
      onMutate: () => {
        onSavingChange(true);
      },
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() });
        onSavingChange(false);
        onClose();
        void navigate({
          to: "/buying/batches/$batchId",
          params: { batchId: String(created.id) },
        });
      },
      onError: (error) => {
        onSavingChange(false);
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const { errors } = form.formState;

  const onValid = (values: CreateBatchFormValues) => {
    setSummary({});
    const tracking = values.forwarderTracking?.trim() ?? "";
    const weight = values.totalWeightKg?.trim() ?? "";
    const note = values.note?.trim() ?? "";
    createMutation.mutate({
      data: {
        forwarderId: Number(values.forwarderId),
        feeBasis: values.feeBasis as FeeBasis,
        forwarderTracking: tracking.length > 0 ? tracking : null,
        totalWeightKg: weight.length > 0 ? weight : null,
        note: note.length > 0 ? note : null,
      },
    });
  };

  const onInvalid = (formErrors: FieldErrors<CreateBatchFormValues>) => {
    const items: ErrorSummaryItem[] = [];
    for (const [name, err] of Object.entries(formErrors)) {
      if (err?.message) {
        items.push({ id: inputIds[name], message: String(err.message) });
      }
    }
    setSummary({ items });
  };

  const submitForm = form.handleSubmit(onValid, onInvalid);

  return (
    <form
      id="create-batch-form"
      noValidate
      onSubmit={submitForm}
      className="flex flex-1 flex-col overflow-hidden"
    >
      <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
        {reloadError}

        <ErrorSummary {...summary}>
          {summary.notice?.kind === "offline" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
              Try again
            </Button>
          )}
        </ErrorSummary>

        <FieldGroup>
          <Field data-invalid={!!errors.forwarderId}>
            <FieldLabel id="create-batch-forwarder-label">Forwarder</FieldLabel>
            <Controller
              control={form.control}
              name="forwarderId"
              render={({ field }) => (
                <ChipGroup
                  aria-labelledby="create-batch-forwarder-label"
                  className="max-w-full flex-wrap overflow-visible"
                  value={field.value}
                  onValueChange={(nextId) => {
                    field.onChange(nextId);
                    const chosen = activeForwarders.find((f) => String(f.id) === nextId);
                    if (chosen) {
                      form.setValue("feeBasis", chosen.feeBasis);
                    }
                  }}
                >
                  {activeForwarders.map((forwarder, index) => (
                    <Chip
                      key={forwarder.id}
                      id={index === 0 ? inputIds.forwarderId : undefined}
                      value={String(forwarder.id)}
                      disabled={createMutation.isPending}
                      className="h-auto! min-h-control-sm max-w-full shrink py-1 text-left whitespace-normal wrap-anywhere"
                    >
                      {forwarder.name}
                    </Chip>
                  ))}
                </ChipGroup>
              )}
            />
            <FieldDescription>
              Need another forwarder?{" "}
              <Link to="/forwarders" onClick={onClose} className="text-primary hover:underline">
                Manage forwarders
              </Link>
            </FieldDescription>
            <FieldError errors={[errors.forwarderId]} />
          </Field>

          <Field data-invalid={!!errors.feeBasis}>
            <FieldLabel id="create-batch-fee-basis-label">Charges by</FieldLabel>
            <Controller
              control={form.control}
              name="feeBasis"
              render={({ field }) => (
                <SegmentedControl
                  id={inputIds.feeBasis}
                  options={FEE_BASIS_OPTIONS}
                  labelledBy="create-batch-fee-basis-label"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={createMutation.isPending}
                />
              )}
            />
            <FieldDescription>
              Pre-filled from the forwarder. Change it if this shipment is charged differently.
            </FieldDescription>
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
            <FieldLabel htmlFor={inputIds.totalWeightKg}>Total weight in kg (Optional)</FieldLabel>
            <Input
              id={inputIds.totalWeightKg}
              inputMode="decimal"
              placeholder="e.g. 4.250"
              aria-invalid={!!errors.totalWeightKg}
              {...form.register("totalWeightKg")}
            />
            <FieldDescription>
              From the forwarder app. Information only; parcel weights split the fee.
            </FieldDescription>
            <FieldError errors={[errors.totalWeightKg]} />
          </Field>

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
      </div>

      <SheetFooter>
        <Button
          type="button"
          variant="secondary"
          disabled={createMutation.isPending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={createMutation.isPending}
          aria-busy={createMutation.isPending}
        >
          {createMutation.isPending ? "Creating…" : "Create batch"}
        </Button>
      </SheetFooter>
    </form>
  );
}
