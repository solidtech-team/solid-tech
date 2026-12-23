import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetChinaOrderQueryKey,
  getListChinaOrdersQueryKey,
  getListCnyTopupsQueryKey,
  problemNotice,
  problemOf,
  useCreateChinaOrder,
  useListCnyTopups,
  useListProductLinks,
  useSearchAdminVariants,
  useUpdateChinaOrder,
  type AdminVariantSearchItem,
  type ChinaOrderDetail,
  type ChinaPlatform,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { CreateChinaOrderRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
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
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { PlusIcon, SearchIcon, Trash2Icon, WalletIcon } from "lucide-react";
import { useState } from "react";
import { Controller, useFieldArray, useForm, useWatch } from "react-hook-form";
import * as z from "zod";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { SegmentedControl } from "@/components/segmented-control";
import { CnyTopupDialog } from "@/features/receiving/cny-topup-dialog";
import { CHINA_PLATFORM_OPTIONS, formatDisplayUrl } from "@/features/receiving/platform-labels";
import { formatCny, formatUsd } from "@/lib/format";

const MONEY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function todayLocalIso(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

const lineFormSchema = z.object({
  variantId: z.number().int().min(1, "Pick a product variant."),
  productId: z.number().int().min(0),
  productName: z.string(),
  variantLabel: z.string(),
  productLinkId: z.string(),
  quantity: z
    .string()
    .trim()
    .min(1, "Enter a quantity.")
    .regex(/^[1-9]\d*$/, "Enter a whole number of 1 or more."),
  unitPriceCny: z
    .string()
    .trim()
    .min(1, "Enter a CNY unit price.")
    .regex(MONEY_PATTERN, "Enter a CNY price with up to 2 decimal places."),
});

const chinaOrderFormSchema = CreateChinaOrderRequest.pick({ platform: true }).extend({
  platformOrderNo: z
    .string()
    .trim()
    .min(1, "Enter the platform order number.")
    .max(64, "Enter an order number of up to 64 characters."),
  orderedOn: z.string().trim().min(1, "Enter a date.").regex(DATE_PATTERN, "Enter a valid date."),
  chinaShippingCny: z
    .string()
    .trim()
    .refine(
      (value) => value === "" || MONEY_PATTERN.test(value),
      "Enter a CNY shipping amount with up to 2 decimal places.",
    ),
  note: z.string().max(1000, "Enter a note of up to 1,000 characters."),
  items: z.array(lineFormSchema).min(1, "Add at least one line."),
});

type ChinaOrderFormValues = z.infer<typeof chinaOrderFormSchema>;

const fieldId = (name: string): string => `china-order-${name.replaceAll(".", "-")}`;

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: fieldId(name), message }));

function emptyLine(): ChinaOrderFormValues["items"][number] {
  return {
    variantId: 0,
    productId: 0,
    productName: "",
    variantLabel: "",
    productLinkId: "",
    quantity: "1",
    unitPriceCny: "",
  };
}

export function ChinaOrderForm({
  order,
  onSaved,
  onCancel,
}: {
  order?: ChinaOrderDetail;
  onSaved: (orderId: number) => void;
  onCancel: () => void;
}) {
  const isEditing = Boolean(order);
  const queryClient = useQueryClient();
  const topupsQuery = useListCnyTopups();
  const balance = topupsQuery.data?.balance;

  const [topupDialogOpen, setTopupDialogOpen] = useState(false);
  const [summary, setSummary] = useState<{
    items?: ErrorSummaryItem[];
    notice?: ProblemNotice;
    offerTopup?: boolean;
  }>({});

  const form = useForm<ChinaOrderFormValues>({
    resolver: zodResolver(chinaOrderFormSchema),
    defaultValues: order
      ? {
          platform: order.platform,
          platformOrderNo: order.platformOrderNo,
          orderedOn: order.orderedOn,
          chinaShippingCny: order.chinaShippingCny ?? "",
          note: order.note ?? "",
          items: order.items.map((line) => ({
            variantId: line.variantId,
            productId: line.productId,
            productName: line.productName,
            variantLabel: line.variantLabel,
            productLinkId: line.productLinkId != null ? String(line.productLinkId) : "",
            quantity: String(line.quantity),
            unitPriceCny: line.unitPriceCny,
          })),
        }
      : {
          platform: "pinduoduo",
          platformOrderNo: "",
          orderedOn: todayLocalIso(),
          chinaShippingCny: "",
          note: "",
          items: [emptyLine()],
        },
  });

  const lines = useFieldArray({ control: form.control, name: "items" });
  const selectedPlatform = useWatch({ control: form.control, name: "platform" });

  const handleMutationError = (error: unknown) => {
    const problem = problemOf(error);
    const fields = applyFieldErrors(error, form.setError);
    if (fields.length > 0) {
      setSummary({ items: toSummary(fields) });
    } else {
      setSummary({
        notice: problemNotice(error, "form"),
        offerTopup: problem?.code === "INSUFFICIENT_CNY_BALANCE",
      });
    }
  };

  const createMutation = useCreateChinaOrder({
    mutation: {
      onSuccess: (created) => {
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
        onSaved(created.id);
      },
      onError: handleMutationError,
    },
  });

  const updateMutation = useUpdateChinaOrder({
    mutation: {
      onSuccess: (updated) => {
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getGetChinaOrderQueryKey(updated.id) });
        void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
        onSaved(updated.id);
      },
      onError: handleMutationError,
    },
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;

  const handlePlatformChange = (next: ChinaPlatform) => {
    if (isEditing) return;
    form.setValue("platform", next, { shouldDirty: true });
    // Clear selected product links since links belong to a specific platform.
    const currentItems = form.getValues("items");
    currentItems.forEach((line, index) => {
      if (line.productLinkId) {
        form.setValue(`items.${index}.productLinkId`, "");
      }
    });
  };

  const onSubmit = (values: ChinaOrderFormValues) => {
    setSummary({});
    const cleanShipping = values.chinaShippingCny.trim();
    const cleanNote = values.note.trim();
    const itemPayloads = values.items.map((line) => ({
      variantId: line.variantId,
      productLinkId: line.productLinkId ? Number(line.productLinkId) : null,
      quantity: Number(line.quantity),
      unitPriceCny: line.unitPriceCny.trim(),
    }));
    if (order) {
      updateMutation.mutate({
        id: order.id,
        data: {
          platformOrderNo: values.platformOrderNo.trim(),
          orderedOn: values.orderedOn.trim(),
          chinaShippingCny: cleanShipping.length > 0 ? cleanShipping : null,
          note: cleanNote.length > 0 ? cleanNote : null,
          items: itemPayloads,
        },
      });
    } else {
      createMutation.mutate({
        data: {
          platform: values.platform,
          platformOrderNo: values.platformOrderNo.trim(),
          orderedOn: values.orderedOn.trim(),
          chinaShippingCny: cleanShipping.length > 0 ? cleanShipping : null,
          note: cleanNote.length > 0 ? cleanNote : null,
          items: itemPayloads,
        },
      });
    }
  };

  const onInvalid = () => {
    const items: ErrorSummaryItem[] = [];
    const errors = form.formState.errors;
    if (errors.platformOrderNo?.message) {
      items.push({
        id: fieldId("platformOrderNo"),
        message: String(errors.platformOrderNo.message),
      });
    }
    if (errors.orderedOn?.message) {
      items.push({ id: fieldId("orderedOn"), message: String(errors.orderedOn.message) });
    }
    if (errors.chinaShippingCny?.message) {
      items.push({
        id: fieldId("chinaShippingCny"),
        message: String(errors.chinaShippingCny.message),
      });
    }
    if (errors.note?.message) {
      items.push({ id: fieldId("note"), message: String(errors.note.message) });
    }
    if (Array.isArray(errors.items)) {
      errors.items.forEach((rowErr, index) => {
        if (!rowErr) return;
        if (rowErr.variantId?.message) {
          items.push({
            id: fieldId(`items.${index}.variantId`),
            message: `Line ${index + 1}: ${String(rowErr.variantId.message)}`,
          });
        }
        if (rowErr.quantity?.message) {
          items.push({
            id: fieldId(`items.${index}.quantity`),
            message: `Line ${index + 1}: ${String(rowErr.quantity.message)}`,
          });
        }
        if (rowErr.unitPriceCny?.message) {
          items.push({
            id: fieldId(`items.${index}.unitPriceCny`),
            message: `Line ${index + 1}: ${String(rowErr.unitPriceCny.message)}`,
          });
        }
      });
    }
    setSummary({ items });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <FigureStrip label="Current CNY balance">
          <FigureItem
            label="CNY balance"
            value={balance ? formatCny(balance.cnyBalance) : "—"}
            footnote="Available for this order"
            className="max-md:col-span-2"
          />
          <FigureItem
            label="USD value"
            value={balance ? formatUsd(balance.usdValue) : "—"}
            footnote="Cost of remaining CNY"
            className="max-md:col-span-2 max-md:border-t md:border-l"
          />
          <FigureItem
            label="Average rate"
            value={balance?.averageRate ?? "—"}
            footnote={
              balance?.averageRate ? "Locked when you save" : "Add a top-up to set the rate"
            }
            className="max-md:col-span-2 max-md:border-t md:border-l"
          />
        </FigureStrip>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setTopupDialogOpen(true)}
          >
            <WalletIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Add top-up
          </Button>
        </div>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit, onInvalid)} className="flex flex-col gap-4">
        {(summary.items?.length || summary.notice) && (
          <ErrorSummary items={summary.items} notice={summary.notice}>
            {summary.offerTopup && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTopupDialogOpen(true)}
              >
                <WalletIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
                Add top-up
              </Button>
            )}
          </ErrorSummary>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Order details</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field>
                <FieldLabel id="china-order-platform-label">Platform</FieldLabel>
                <Controller
                  control={form.control}
                  name="platform"
                  render={({ field }) => (
                    <SegmentedControl
                      id="china-order-platform"
                      labelledBy="china-order-platform-label"
                      options={CHINA_PLATFORM_OPTIONS}
                      value={field.value}
                      onChange={handlePlatformChange}
                      disabled={isSubmitting || isEditing}
                    />
                  )}
                />
              </Field>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field data-invalid={form.formState.errors.platformOrderNo ? "true" : undefined}>
                  <FieldLabel htmlFor={fieldId("platformOrderNo")}>
                    Platform order number
                  </FieldLabel>
                  <Input
                    id={fieldId("platformOrderNo")}
                    placeholder="261206-520733376911082"
                    maxLength={64}
                    aria-invalid={form.formState.errors.platformOrderNo ? "true" : undefined}
                    disabled={isSubmitting}
                    {...form.register("platformOrderNo")}
                  />
                  <FieldError>{form.formState.errors.platformOrderNo?.message}</FieldError>
                </Field>

                <Field data-invalid={form.formState.errors.orderedOn ? "true" : undefined}>
                  <FieldLabel htmlFor={fieldId("orderedOn")}>Order date</FieldLabel>
                  <Input
                    id={fieldId("orderedOn")}
                    type="date"
                    aria-invalid={form.formState.errors.orderedOn ? "true" : undefined}
                    disabled={isSubmitting}
                    {...form.register("orderedOn")}
                  />
                  <FieldError>{form.formState.errors.orderedOn?.message}</FieldError>
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <Field data-invalid={form.formState.errors.chinaShippingCny ? "true" : undefined}>
                  <FieldLabel htmlFor={fieldId("chinaShippingCny")}>
                    China shipping in CNY (Optional)
                  </FieldLabel>
                  <div className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 type-body text-ink-muted"
                    >
                      ¥
                    </span>
                    <Input
                      id={fieldId("chinaShippingCny")}
                      inputMode="decimal"
                      placeholder="0.00"
                      className="pl-8 text-right tabular-nums"
                      aria-invalid={form.formState.errors.chinaShippingCny ? "true" : undefined}
                      disabled={isSubmitting}
                      {...form.register("chinaShippingCny")}
                    />
                  </div>
                  <FieldDescription>Leave blank when the store includes shipping.</FieldDescription>
                  <FieldError>{form.formState.errors.chinaShippingCny?.message}</FieldError>
                </Field>

                <Field data-invalid={form.formState.errors.note ? "true" : undefined}>
                  <FieldLabel htmlFor={fieldId("note")}>Note (Optional)</FieldLabel>
                  <Textarea
                    id={fieldId("note")}
                    rows={2}
                    maxLength={1000}
                    placeholder="Replacement units, colour notes, or store details"
                    aria-invalid={form.formState.errors.note ? "true" : undefined}
                    disabled={isSubmitting}
                    {...form.register("note")}
                  />
                  <FieldError>{form.formState.errors.note?.message}</FieldError>
                </Field>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <CardTitle>Order lines</CardTitle>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isSubmitting}
              onClick={() => lines.append(emptyLine())}
            >
              <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add line
            </Button>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            {lines.fields.map((fieldItem, index) => (
              <OrderLineEditor
                key={fieldItem.id}
                index={index}
                platform={selectedPlatform}
                form={form}
                canRemove={lines.fields.length > 1}
                disabled={isSubmitting}
                onRemove={() => lines.remove(index)}
              />
            ))}
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-3">
            <p className="type-body-sm text-ink-muted">
              {order
                ? `Locked rate ${order.cnyPerUsd} stays unchanged.`
                : "The current average rate is locked when you save."}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="secondary" disabled={isSubmitting} onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? "Saving…" : isEditing ? "Save changes" : "Save order"}
              </Button>
            </div>
          </CardFooter>
        </Card>
      </form>

      <CnyTopupDialog
        open={topupDialogOpen}
        onOpenChange={setTopupDialogOpen}
        onSaved={() => {
          if (summary.offerTopup) {
            setSummary({});
          }
        }}
      />
    </div>
  );
}

function OrderLineEditor({
  index,
  platform,
  form,
  canRemove,
  disabled,
  onRemove,
}: {
  index: number;
  platform: ChinaPlatform;
  form: ReturnType<typeof useForm<ChinaOrderFormValues>>;
  canRemove: boolean;
  disabled: boolean;
  onRemove: () => void;
}) {
  const variantId = useWatch({ control: form.control, name: `items.${index}.variantId` });
  const productId = useWatch({ control: form.control, name: `items.${index}.productId` });
  const productName = useWatch({ control: form.control, name: `items.${index}.productName` });
  const variantLabel = useWatch({ control: form.control, name: `items.${index}.variantLabel` });

  const [variantQuery, setVariantQuery] = useState("");
  const [pickingVariant, setPickingVariant] = useState(variantId <= 0);

  const searchQuery = useSearchAdminVariants(
    { q: variantQuery.trim() || undefined, page: 0, size: 12 },
    { query: { enabled: pickingVariant } },
  );

  const linksQuery = useListProductLinks(productId, {
    query: { enabled: productId > 0 },
  });

  const matchingLinks = (linksQuery.data?.items ?? [])
    .filter(
      (link) =>
        link.platform === platform &&
        (link.variantId === null || link.variantId === undefined || link.variantId === variantId),
    )
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));

  const rowErrors = form.formState.errors.items?.[index];

  const selectVariant = (choice: AdminVariantSearchItem) => {
    form.setValue(`items.${index}.variantId`, choice.variantId, { shouldValidate: true });
    form.setValue(`items.${index}.productId`, choice.productId);
    form.setValue(`items.${index}.productName`, choice.productName);
    form.setValue(`items.${index}.variantLabel`, choice.variantLabel ?? "");
    form.setValue(`items.${index}.productLinkId`, "");
    setPickingVariant(false);
    setVariantQuery("");
  };

  return (
    <div className="flex flex-col gap-4 rounded-md border border-line bg-surface-sunken p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="type-label text-ink">Line {index + 1}</span>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={onRemove}
            className="text-danger hover:text-danger"
          >
            <Trash2Icon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Remove
          </Button>
        )}
      </div>

      <Field data-invalid={rowErrors?.variantId ? "true" : undefined}>
        <FieldLabel htmlFor={fieldId(`items.${index}.variantId`)}>Variant</FieldLabel>
        {variantId > 0 && !pickingVariant ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface-raised px-3 py-2">
            <div className="min-w-0">
              <p className="type-label text-ink">{productName}</p>
              <p className="type-caption text-ink-muted">{variantLabel}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => setPickingVariant(true)}
            >
              Change
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="relative">
              <SearchIcon
                aria-hidden="true"
                strokeWidth={2}
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
              />
              <Input
                id={fieldId(`items.${index}.variantId`)}
                value={variantQuery}
                onChange={(event) => setVariantQuery(event.target.value)}
                placeholder="Search by product or variant name"
                className="pl-10"
                disabled={disabled}
              />
            </div>
            <div className="max-h-48 overflow-y-auto rounded-md border border-line bg-surface-raised">
              {searchQuery.isPending ? (
                <p className="px-3 py-2 type-body-sm text-ink-muted">Searching variants…</p>
              ) : (searchQuery.data?.items.length ?? 0) === 0 ? (
                <p className="px-3 py-2 type-body-sm text-ink-muted">No matching variants.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {searchQuery.data?.items.map((choice) => (
                    <li key={choice.variantId}>
                      <button
                        type="button"
                        onClick={() => selectVariant(choice)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left hover:bg-shelf"
                      >
                        <span className="min-w-0">
                          <span className="block type-label text-ink">{choice.productName}</span>
                          <span className="block type-caption text-ink-muted">
                            {choice.variantLabel}
                            {!choice.isActive ? " · Archived" : ""}
                          </span>
                        </span>
                        <span className="shrink-0 type-caption text-ink-muted tabular-nums">
                          {choice.availableStock} avail.
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
        <FieldError>{rowErrors?.variantId?.message}</FieldError>
      </Field>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field data-invalid={rowErrors?.quantity ? "true" : undefined}>
          <FieldLabel htmlFor={fieldId(`items.${index}.quantity`)}>Quantity</FieldLabel>
          <Input
            id={fieldId(`items.${index}.quantity`)}
            inputMode="numeric"
            className="text-right tabular-nums"
            aria-invalid={rowErrors?.quantity ? "true" : undefined}
            disabled={disabled}
            {...form.register(`items.${index}.quantity`)}
          />
          <FieldError>{rowErrors?.quantity?.message}</FieldError>
        </Field>

        <Field data-invalid={rowErrors?.unitPriceCny ? "true" : undefined}>
          <FieldLabel htmlFor={fieldId(`items.${index}.unitPriceCny`)}>Unit price (CNY)</FieldLabel>
          <div className="relative">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 type-body text-ink-muted"
            >
              ¥
            </span>
            <Input
              id={fieldId(`items.${index}.unitPriceCny`)}
              inputMode="decimal"
              placeholder="0.00"
              className="pl-8 text-right tabular-nums"
              aria-invalid={rowErrors?.unitPriceCny ? "true" : undefined}
              disabled={disabled}
              {...form.register(`items.${index}.unitPriceCny`)}
            />
          </div>
          <FieldError>{rowErrors?.unitPriceCny?.message}</FieldError>
        </Field>

        <Field>
          <FieldLabel htmlFor={fieldId(`items.${index}.productLinkId`)}>
            Product link (Optional)
          </FieldLabel>
          <Select
            id={fieldId(`items.${index}.productLinkId`)}
            disabled={disabled || productId <= 0}
            {...form.register(`items.${index}.productLinkId`)}
          >
            <option value="">
              {productId <= 0
                ? "Pick a variant first"
                : matchingLinks.length === 0
                  ? "No links for this platform"
                  : "No link selected"}
            </option>
            {matchingLinks.map((link) => (
              <option key={link.id} value={String(link.id)}>
                {link.isCurrent ? "" : "[Replaced] "}
                {formatDisplayUrl(link.url)}
              </option>
            ))}
          </Select>
        </Field>
      </div>
    </div>
  );
}
