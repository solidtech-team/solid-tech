import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListSuppliersQueryKey,
  problemNotice,
  useCreateSupplier,
  useUpdateSupplier,
  type FormFieldError,
  type ProblemNotice,
  type Supplier,
} from "@solid-tech/api-client";
import { CreateSupplierRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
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
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { CheckIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import {
  cleanTelegramInput,
  formatDisplayPhone,
  formatShortDate,
  isValidTelegramUsername,
  normalizePhonePreview,
} from "@/features/receiving/supplier-format";

const supplierFormSchema = CreateSupplierRequest.pick({ name: true }).extend({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Enter a name of up to 100 characters."),
  phone: z
    .string()
    .max(30, "Enter a phone of up to 30 characters.")
    .refine(
      (val) => val.trim() === "" || normalizePhonePreview(val) !== null,
      "Use 9 or 10 local digits like 012 345 678, or an international number starting with +.",
    ),
  telegram: z
    .string()
    .max(120, "Enter a shorter Telegram username.")
    .refine(
      (val) => isValidTelegramUsername(val),
      "Use 5 to 32 letters, numbers or underscores, or paste a t.me link.",
    ),
  note: z.string().max(2000, "Enter a note of up to 2000 characters."),
});

type SupplierFormValues = z.infer<typeof supplierFormSchema>;

const inputIds: Record<string, string> = {
  name: "supplier-name",
  phone: "supplier-phone",
  telegram: "supplier-telegram",
  note: "supplier-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

// Key Screens artboard #62 ("Admin · Edit a supplier") — Add & Edit modes. No delete button.
export function SupplierSheet({
  open,
  onOpenChange,
  editingSupplier,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingSupplier: Supplier | null;
}) {
  const queryClient = useQueryClient();
  const isEditing = editingSupplier != null;
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<SupplierFormValues>({
    resolver: zodResolver(supplierFormSchema),
    defaultValues: { name: "", phone: "", telegram: "", note: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        name: editingSupplier?.name ?? "",
        phone: editingSupplier?.phone ? formatDisplayPhone(editingSupplier.phone) : "",
        telegram: editingSupplier?.telegram ?? "",
        note: editingSupplier?.note ?? "",
      });
      setSummary({});
    }
  }, [open, editingSupplier, form]);

  const handleSaveSuccess = async () => {
    await queryClient.invalidateQueries({ queryKey: getListSuppliersQueryKey() });
    onOpenChange(false);
  };

  const handleSaveError = (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const createMutation = useCreateSupplier({
    mutation: { onSuccess: handleSaveSuccess, onError: handleSaveError },
  });

  const updateMutation = useUpdateSupplier({
    mutation: { onSuccess: handleSaveSuccess, onError: handleSaveError },
  });

  const isPending = createMutation.isPending || updateMutation.isPending;
  const watchedPhone = form.watch("phone");
  const normalizedPhone = normalizePhonePreview(watchedPhone);
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    const telegram = cleanTelegramInput(values.telegram);
    const payload = {
      name: values.name.trim(),
      phone: values.phone.trim() || null,
      telegram: telegram || null,
      note: values.note.trim() || null,
    };
    if (isEditing) {
      updateMutation.mutate({ id: editingSupplier.id, data: payload });
    } else {
      createMutation.mutate({ data: payload });
    }
  });

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{isEditing ? "Edit supplier" : "Add supplier"}</SheetTitle>
        </SheetHeader>

        <form
          id="supplier-form"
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
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="supplier-name">Name</FieldLabel>
                <Input
                  id="supplier-name"
                  placeholder="Sun Tech Supply"
                  autoComplete="off"
                  aria-invalid={!!errors.name}
                  {...form.register("name")}
                />
                <FieldError errors={[errors.name]} />
              </Field>

              <Field data-invalid={!!errors.phone}>
                <FieldLabel htmlFor="supplier-phone">
                  Phone <span className="font-normal text-ink-muted">Optional</span>
                </FieldLabel>
                <Input
                  id="supplier-phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="012 345 678"
                  autoComplete="off"
                  aria-invalid={!!errors.phone}
                  {...form.register("phone")}
                />
                {normalizedPhone && (
                  <FieldDescription>
                    Saved as {formatDisplayPhone(normalizedPhone)}.
                  </FieldDescription>
                )}
                <FieldError errors={[errors.phone]} />
              </Field>

              <Field data-invalid={!!errors.telegram}>
                <FieldLabel htmlFor="supplier-telegram">
                  Telegram username <span className="font-normal text-ink-muted">Optional</span>
                </FieldLabel>
                <div className="relative flex items-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 type-body text-ink-muted select-none"
                  >
                    @
                  </span>
                  <Input
                    id="supplier-telegram"
                    placeholder="suntechsupply"
                    autoComplete="off"
                    className="pl-8"
                    aria-invalid={!!errors.telegram}
                    {...form.register("telegram", {
                      onBlur: (event) => {
                        const cleaned = cleanTelegramInput(event.target.value);
                        if (cleaned !== event.target.value) {
                          form.setValue("telegram", cleaned, { shouldValidate: true });
                        }
                      },
                    })}
                  />
                </div>
                <FieldDescription>
                  Type the username, or paste a t.me link and we keep the username.
                </FieldDescription>
                <FieldError errors={[errors.telegram]} />
              </Field>

              <Field data-invalid={!!errors.note}>
                <FieldLabel htmlFor="supplier-note">
                  Note <span className="font-normal text-ink-muted">Optional</span>
                </FieldLabel>
                <Textarea
                  id="supplier-note"
                  placeholder="Cables, mice and accessories. Delivers Tuesday and Friday."
                  aria-invalid={!!errors.note}
                  {...form.register("note")}
                />
                <FieldDescription>
                  For admins and staff recording arrivals: what they sell, how to order.
                </FieldDescription>
                <FieldError errors={[errors.note]} />
              </Field>
            </FieldGroup>

            {isEditing && (
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg bg-surface-sunken px-5 py-4 type-body-sm">
                <dt className="text-ink-muted">Default supplier for</dt>
                <dd className="text-right font-semibold text-ink tabular-nums">
                  {editingSupplier.defaultProductCount}{" "}
                  {editingSupplier.defaultProductCount === 1 ? "product" : "products"}
                </dd>
                <dt className="text-ink-muted">Arrivals from them</dt>
                <dd className="text-right font-semibold text-ink tabular-nums">
                  {editingSupplier.arrivalCount}
                  {editingSupplier.lastArrivalAt
                    ? `, last on ${formatShortDate(editingSupplier.lastArrivalAt)}`
                    : ""}
                </dd>
              </dl>
            )}
          </div>

          <SheetFooter>
            <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending}>
              {isEditing && (
                <CheckIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              )}
              {isPending
                ? isEditing
                  ? "Saving…"
                  : "Adding…"
                : isEditing
                  ? "Save supplier"
                  : "Add supplier"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
