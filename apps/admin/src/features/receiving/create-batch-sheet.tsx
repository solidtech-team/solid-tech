import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListBatchesQueryKey,
  problemNotice,
  useCreateBatch,
  useListForwarders,
  type FeeBasis,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Select } from "@solid-tech/ui/components/select";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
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
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const forwardersQuery = useListForwarders({ query: { enabled: open } });
  const activeForwarders = (forwardersQuery.data ?? []).filter((f) => f.isActive);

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

  useEffect(() => {
    if (open) {
      const first = activeForwarders[0];
      form.reset({
        forwarderId: first ? String(first.id) : "",
        feeBasis: first?.feeBasis ?? "weight",
        forwarderTracking: "",
        totalWeightKg: "",
        note: "",
      });
      setSummary({});
    }
    // Reset only when the sheet opens or active forwarders arrive while empty.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeForwarders.length]);

  const createMutation = useCreateBatch({
    mutation: {
      onSuccess: async (created) => {
        await queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() });
        onOpenChange(false);
        void navigate({
          to: "/buying/batches/$batchId",
          params: { batchId: String(created.id) },
        });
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

  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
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
  });

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && createMutation.isPending) {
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

        <form
          id="create-batch-form"
          noValidate
          onSubmit={submitForm}
          className="flex flex-1 flex-col overflow-hidden"
        >
          <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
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
              <Field data-invalid={!!errors.forwarderId}>
                <FieldLabel htmlFor={inputIds.forwarderId}>Forwarder</FieldLabel>
                <Controller
                  control={form.control}
                  name="forwarderId"
                  render={({ field }) => (
                    <Select
                      id={inputIds.forwarderId}
                      value={field.value}
                      aria-invalid={!!errors.forwarderId}
                      onChange={(event) => {
                        const nextId = event.target.value;
                        field.onChange(nextId);
                        const chosen = activeForwarders.find((f) => String(f.id) === nextId);
                        if (chosen) {
                          form.setValue("feeBasis", chosen.feeBasis);
                        }
                      }}
                    >
                      {activeForwarders.length === 0 ? (
                        <option value="">No active forwarders</option>
                      ) : (
                        activeForwarders.map((forwarder) => (
                          <option key={forwarder.id} value={String(forwarder.id)}>
                            {forwarder.name}
                          </option>
                        ))
                      )}
                    </Select>
                  )}
                />
                <FieldDescription>
                  Need another forwarder?{" "}
                  <Link
                    to="/forwarders"
                    onClick={() => onOpenChange(false)}
                    className="text-primary hover:underline"
                  >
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
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            {activeForwarders.length === 0 && !forwardersQuery.isPending ? (
              <Link
                to="/forwarders"
                onClick={() => onOpenChange(false)}
                className={buttonVariants()}
              >
                Add forwarder first
              </Link>
            ) : (
              <Button
                type="submit"
                disabled={createMutation.isPending || activeForwarders.length === 0}
                aria-busy={createMutation.isPending}
              >
                {createMutation.isPending ? "Creating…" : "Create batch"}
              </Button>
            )}
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
