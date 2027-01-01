import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListDeliveryMethodsQueryKey,
  problemNotice,
  useUpdateDeliveryMethod,
  type CostPayer,
  type DeliveryMethod,
  type DeliveryZone,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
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
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Controller, type FieldErrors, useForm } from "react-hook-form";
import * as z from "zod";
import { SegmentedControl } from "@/components/segmented-control";

const MONEY_RE = /^\d{1,8}(\.\d{1,2})?$/;
const INTEGER_RE = /^\d+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const ZONE_OPTIONS: ReadonlyArray<{ value: DeliveryZone; label: string }> = [
  { value: "pickup", label: "Pickup" },
  { value: "phnom_penh", label: "Phnom Penh" },
  { value: "province", label: "Province" },
];

const PAYER_OPTIONS: ReadonlyArray<{ value: CostPayer; label: string }> = [
  { value: "shop", label: "Shop" },
  { value: "customer", label: "Customer" },
];

const YES_NO_OPTIONS: ReadonlyArray<{ value: "yes" | "no"; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

const STATUS_OPTIONS: ReadonlyArray<{ value: "active" | "inactive"; label: string }> = [
  { value: "active", label: "Active" },
  { value: "inactive", label: "Inactive" },
];

const deliveryMethodSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Enter a method name.")
      .max(100, "Enter a method name of up to 100 characters."),
    zone: z.enum(["pickup", "phnom_penh", "province"]),
    defaultFee: z
      .string()
      .trim()
      .refine((v) => MONEY_RE.test(v), "Enter a default fee of 0 or more (up to 2 decimals)."),
    defaultCost: z
      .string()
      .trim()
      .refine((v) => MONEY_RE.test(v), "Enter a default cost of 0 or more (up to 2 decimals)."),
    costPaidBy: z.enum(["shop", "customer"]),
    allowsPayOnDelivery: z.enum(["yes", "no"]),
    transitDays: z
      .string()
      .trim()
      .refine((v) => {
        if (!v) return true;
        if (!INTEGER_RE.test(v)) return false;
        const n = Number(v);
        return n >= 0 && n <= 365;
      }, "Enter whole transit days between 0 and 365, or leave blank."),
    sameDayCutoff: z
      .string()
      .trim()
      .refine((v) => !v || TIME_RE.test(v), "Use 24-hour HH:MM time (e.g. 12:00)."),
    status: z.enum(["active", "inactive"]),
  })
  .superRefine((values, ctx) => {
    const days = values.transitDays.trim();
    const cutoff = values.sameDayCutoff.trim();
    if (cutoff && (!days || Number(days) === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["sameDayCutoff"],
        message: "Set transit days above 0 before adding a same-day cutoff.",
      });
    }
  });

type DeliveryMethodFormValues = z.infer<typeof deliveryMethodSchema>;

const inputIds: Record<string, string> = {
  name: "dm-name",
  zone: "dm-zone",
  defaultFee: "dm-default-fee",
  defaultCost: "dm-default-cost",
  costPaidBy: "dm-cost-paid-by",
  allowsPayOnDelivery: "dm-pay-on-delivery",
  transitDays: "dm-transit-days",
  sameDayCutoff: "dm-same-day-cutoff",
  status: "dm-status",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function DeliveryMethodSheet({
  method,
  onOpenChange,
}: {
  method: DeliveryMethod | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isSaving) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Sheet open={method !== null} onOpenChange={handleOpenChange}>
      <SheetContent side="right">
        <SheetHeader>
          <SheetTitle>{method ? `Edit ${method.name}` : "Edit delivery method"}</SheetTitle>
          {method && <SheetDescription>Code: {method.code}</SheetDescription>}
        </SheetHeader>

        {method && (
          <DeliveryMethodForm
            key={method.id}
            method={method}
            onSavingChange={setIsSaving}
            onClose={() => onOpenChange(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function DeliveryMethodForm({
  method,
  onSavingChange,
  onClose,
}: {
  method: DeliveryMethod;
  onSavingChange: (saving: boolean) => void;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<DeliveryMethodFormValues>({
    resolver: zodResolver(deliveryMethodSchema),
    defaultValues: {
      name: method.name,
      zone: method.zone,
      defaultFee: method.defaultFee,
      defaultCost: method.defaultCost,
      costPaidBy: method.costPaidBy,
      allowsPayOnDelivery: method.allowsPayOnDelivery ? "yes" : "no",
      transitDays: method.transitDays === null ? "" : String(method.transitDays),
      sameDayCutoff: method.sameDayCutoff ?? "",
      status: method.isActive ? "active" : "inactive",
    },
  });

  const updateMutation = useUpdateDeliveryMethod({
    mutation: {
      onMutate: () => {
        onSavingChange(true);
      },
      onSuccess: (updated) => {
        queryClient.setQueryData<DeliveryMethod[]>(getListDeliveryMethodsQueryKey(), (list) =>
          list?.map((item) => (item.id === updated.id ? updated : item)),
        );
        void queryClient.invalidateQueries({ queryKey: getListDeliveryMethodsQueryKey() });
        onSavingChange(false);
        onClose();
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

  const onValid = (values: DeliveryMethodFormValues) => {
    setSummary({});
    const daysText = values.transitDays.trim();
    const cutoffText = values.sameDayCutoff.trim();
    updateMutation.mutate({
      id: method.id,
      data: {
        name: values.name.trim(),
        zone: values.zone,
        defaultFee: values.defaultFee.trim(),
        defaultCost: values.defaultCost.trim(),
        costPaidBy: values.costPaidBy,
        allowsPayOnDelivery: values.allowsPayOnDelivery === "yes",
        transitDays: daysText ? Number(daysText) : null,
        sameDayCutoff: cutoffText ? cutoffText : null,
        isActive: values.status === "active",
      },
    });
  };

  const onInvalid = (formErrors: FieldErrors<DeliveryMethodFormValues>) => {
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
      id="edit-delivery-method-form"
      noValidate
      onSubmit={submitForm}
      className="flex flex-1 flex-col overflow-hidden"
    >
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-6">
        <ErrorSummary {...summary}>
          {summary.notice?.kind === "offline" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
              Try again
            </Button>
          )}
        </ErrorSummary>

        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor={inputIds.name}>Method name</FieldLabel>
            <Input
              id={inputIds.name}
              aria-invalid={!!errors.name}
              disabled={updateMutation.isPending}
              {...form.register("name")}
            />
            <FieldError errors={[errors.name]} />
          </Field>

          <Field data-invalid={!!errors.zone}>
            <FieldLabel id="dm-zone-label">Zone</FieldLabel>
            <Controller
              control={form.control}
              name="zone"
              render={({ field }) => (
                <SegmentedControl
                  id={inputIds.zone}
                  options={ZONE_OPTIONS}
                  labelledBy="dm-zone-label"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={updateMutation.isPending}
                />
              )}
            />
            <FieldError errors={[errors.zone]} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field data-invalid={!!errors.defaultFee}>
              <FieldLabel htmlFor={inputIds.defaultFee}>Default fee (USD)</FieldLabel>
              <Input
                id={inputIds.defaultFee}
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!!errors.defaultFee}
                disabled={updateMutation.isPending}
                className="tabular-nums"
                {...form.register("defaultFee")}
              />
              <FieldDescription>Charged to customer</FieldDescription>
              <FieldError errors={[errors.defaultFee]} />
            </Field>

            <Field data-invalid={!!errors.defaultCost}>
              <FieldLabel htmlFor={inputIds.defaultCost}>Default cost (USD)</FieldLabel>
              <Input
                id={inputIds.defaultCost}
                inputMode="decimal"
                placeholder="0.00"
                aria-invalid={!!errors.defaultCost}
                disabled={updateMutation.isPending}
                className="tabular-nums"
                {...form.register("defaultCost")}
              />
              <FieldDescription>Estimated courier cost</FieldDescription>
              <FieldError errors={[errors.defaultCost]} />
            </Field>
          </div>

          <Field data-invalid={!!errors.costPaidBy}>
            <FieldLabel id="dm-payer-label">Who pays the courier</FieldLabel>
            <Controller
              control={form.control}
              name="costPaidBy"
              render={({ field }) => (
                <SegmentedControl
                  id={inputIds.costPaidBy}
                  options={PAYER_OPTIONS}
                  labelledBy="dm-payer-label"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={updateMutation.isPending}
                />
              )}
            />
            <FieldError errors={[errors.costPaidBy]} />
          </Field>

          <Field data-invalid={!!errors.allowsPayOnDelivery}>
            <FieldLabel id="dm-pod-label">Allow pay on delivery</FieldLabel>
            <Controller
              control={form.control}
              name="allowsPayOnDelivery"
              render={({ field }) => (
                <SegmentedControl
                  id={inputIds.allowsPayOnDelivery}
                  options={YES_NO_OPTIONS}
                  labelledBy="dm-pod-label"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={updateMutation.isPending}
                />
              )}
            />
            <FieldDescription>
              Usually enabled only for Grab methods (customer scans KHQR when the driver arrives).
            </FieldDescription>
            <FieldError errors={[errors.allowsPayOnDelivery]} />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field data-invalid={!!errors.transitDays}>
              <FieldLabel htmlFor={inputIds.transitDays}>Transit days (Optional)</FieldLabel>
              <Input
                id={inputIds.transitDays}
                inputMode="numeric"
                placeholder="None"
                aria-invalid={!!errors.transitDays}
                disabled={updateMutation.isPending}
                className="tabular-nums"
                {...form.register("transitDays")}
              />
              <FieldDescription>Blank = no auto rule</FieldDescription>
              <FieldError errors={[errors.transitDays]} />
            </Field>

            <Field data-invalid={!!errors.sameDayCutoff}>
              <FieldLabel htmlFor={inputIds.sameDayCutoff}>Same-day cutoff (Optional)</FieldLabel>
              <Input
                id={inputIds.sameDayCutoff}
                placeholder="12:00"
                aria-invalid={!!errors.sameDayCutoff}
                disabled={updateMutation.isPending}
                className="tabular-nums"
                {...form.register("sameDayCutoff")}
              />
              <FieldDescription>24-hour HH:MM</FieldDescription>
              <FieldError errors={[errors.sameDayCutoff]} />
            </Field>
          </div>

          <Field data-invalid={!!errors.status}>
            <FieldLabel id="dm-status-label">Status</FieldLabel>
            <Controller
              control={form.control}
              name="status"
              render={({ field }) => (
                <SegmentedControl
                  id={inputIds.status}
                  options={STATUS_OPTIONS}
                  labelledBy="dm-status-label"
                  value={field.value}
                  onChange={field.onChange}
                  disabled={updateMutation.isPending}
                />
              )}
            />
            <FieldError errors={[errors.status]} />
          </Field>
        </FieldGroup>
      </div>

      <SheetFooter>
        <Button
          type="button"
          variant="secondary"
          disabled={updateMutation.isPending}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          form="edit-delivery-method-form"
          disabled={updateMutation.isPending}
          aria-busy={updateMutation.isPending}
        >
          {updateMutation.isPending ? "Saving…" : "Save changes"}
        </Button>
      </SheetFooter>
    </form>
  );
}
