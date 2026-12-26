import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetChinaOrderQueryKey,
  getListChinaOrdersQueryKey,
  getListCnyTopupsQueryKey,
  previewChinaOrder,
  problemNotice,
  problemOf,
  useCreateChinaOrder,
  useListCnyTopups,
  useListProductLinks,
  useSearchStaffVariants,
  useUpdateChinaOrder,
  type ChinaOrderDetail,
  type ChinaOrderPreviewResponse,
  type ChinaPlatform,
  type FormFieldError,
  type PreviewChinaOrderItemRequest,
  type ProblemNotice,
  type VariantSearchItem,
} from "@solid-tech/api-client";
import { CreateChinaOrderRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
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
import { Select } from "@solid-tech/ui/components/select";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker } from "@tanstack/react-router";
import {
  ArrowLeftIcon,
  LockIcon,
  PlusIcon,
  SearchIcon,
  Trash2Icon,
  WalletIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from "react-hook-form";
import * as z from "zod";
import { RefetchDim } from "@/components/refetch-dim";
import { SegmentedControl } from "@/components/segmented-control";
import { CnyTopupDialog } from "@/features/receiving/cny-topup-dialog";
import {
  CHINA_PLATFORM_OPTIONS,
  formatChinaPlatform,
  formatDisplayUrl,
} from "@/features/receiving/platform-labels";
import { formatCny, formatUsd } from "@/lib/format";
import { todayLocalIso } from "@/lib/local-date";
import { useIsStuck } from "@/lib/use-is-stuck";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

const MONEY_PATTERN = /^\d{1,8}(\.\d{1,2})?$/;
const QUANTITY_PATTERN = /^[1-9]\d*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LINE_QUANTITY = 9999;
const PREVIEW_DEBOUNCE_MS = 200;
const VARIANT_SEARCH_DEBOUNCE_MS = 250;

const lineFormSchema = z.object({
  variantId: z.number().int().min(1, "Pick a product variant."),
  /** The search is open on a line that already has a variant. Save waits for a pick or Cancel. */
  isChangingVariant: z
    .boolean()
    .refine((value) => !value, "Pick a variant, or press Cancel to keep the old one."),
  productId: z.number().int().min(0),
  productName: z.string(),
  variantLabel: z.string(),
  productLinkId: z.string(),
  productLinkUrl: z.string(),
  quantity: z
    .string()
    .trim()
    .min(1, "Enter a quantity.")
    .regex(QUANTITY_PATTERN, "Enter a whole number of 1 or more.")
    .refine((value) => Number(value) <= MAX_LINE_QUANTITY, "Enter 9,999 or fewer."),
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
    isChangingVariant: false,
    productId: 0,
    productName: "",
    variantLabel: "",
    productLinkId: "",
    productLinkUrl: "",
    quantity: "1",
    unitPriceCny: "",
  };
}

interface PreviewInput {
  orderId: number | null;
  chinaShippingCny: string | null;
  items: PreviewChinaOrderItemRequest[];
  hasContent: boolean;
  hasInvalidShipping: boolean;
  hasInvalidLineInput: boolean;
  skippedLineCount: number;
}

function buildPreviewInput(
  orderId: number | null,
  rawShipping: string | undefined,
  rawItems: ReadonlyArray<{ quantity?: string; unitPriceCny?: string }> | undefined,
): PreviewInput {
  const trimmedShipping = (rawShipping ?? "").trim();
  const hasInvalidShipping = trimmedShipping.length > 0 && !MONEY_PATTERN.test(trimmedShipping);
  const validShipping = trimmedShipping.length > 0 && !hasInvalidShipping ? trimmedShipping : null;

  const validItems: PreviewChinaOrderItemRequest[] = [];
  let skippedLineCount = 0;
  let hasInvalidLineInput = false;
  for (const line of rawItems ?? []) {
    const qtyText = (line.quantity ?? "").trim();
    const priceText = (line.unitPriceCny ?? "").trim();
    const qtyValid =
      QUANTITY_PATTERN.test(qtyText) &&
      Number(qtyText) >= 1 &&
      Number(qtyText) <= MAX_LINE_QUANTITY;
    const priceValid = MONEY_PATTERN.test(priceText);
    if (!qtyValid || !priceValid) {
      skippedLineCount += 1;
      if ((qtyText.length > 0 && !qtyValid) || (priceText.length > 0 && !priceValid)) {
        hasInvalidLineInput = true;
      }
      continue;
    }
    validItems.push({ quantity: Number(qtyText), unitPriceCny: priceText });
  }

  return {
    orderId,
    chinaShippingCny: validShipping,
    items: validItems,
    hasContent: orderId !== null || validItems.length > 0 || validShipping !== null,
    hasInvalidShipping,
    hasInvalidLineInput,
    skippedLineCount,
  };
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export function ChinaOrderForm({
  order,
  onSaved,
  onCancel,
}: {
  order?: ChinaOrderDetail;
  onSaved: (orderId: number) => Promise<void> | void;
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
            isChangingVariant: false,
            productId: line.productId,
            productName: line.productName,
            variantLabel: line.variantLabel,
            productLinkId: line.productLinkId != null ? String(line.productLinkId) : "",
            productLinkUrl: line.productLinkUrl ?? "",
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
  const watchedShipping = useWatch({ control: form.control, name: "chinaShippingCny" });
  const watchedItems = useWatch({ control: form.control, name: "items" });

  const previewInput = useMemo(
    () => buildPreviewInput(order?.id ?? null, watchedShipping, watchedItems),
    [order?.id, watchedShipping, watchedItems],
  );
  const previewPayloadKey = useMemo(
    () =>
      JSON.stringify({
        orderId: previewInput.orderId,
        chinaShippingCny: previewInput.chinaShippingCny,
        items: previewInput.items,
      }),
    [previewInput],
  );
  const debouncedPreviewKey = useDebouncedValue(previewPayloadKey, PREVIEW_DEBOUNCE_MS);
  const debouncedPreview = useMemo(() => {
    const parsed = JSON.parse(debouncedPreviewKey) as {
      orderId: number | null;
      chinaShippingCny: string | null;
      items: PreviewChinaOrderItemRequest[];
    };
    return {
      ...parsed,
      hasContent:
        parsed.orderId !== null || parsed.items.length > 0 || parsed.chinaShippingCny !== null,
    };
  }, [debouncedPreviewKey]);

  const previewQuery = useQuery<ChinaOrderPreviewResponse>({
    queryKey: [
      "china-orders",
      "preview",
      debouncedPreviewKey,
      balance?.cnyBalance ?? null,
      balance?.averageRate ?? null,
    ],
    queryFn: ({ signal }) =>
      previewChinaOrder(
        {
          orderId: debouncedPreview.orderId,
          chinaShippingCny: debouncedPreview.chinaShippingCny,
          items: debouncedPreview.items,
        },
        { signal },
      ),
    enabled: debouncedPreview.hasContent,
    placeholderData: keepPreviousData,
    retry: false,
  });

  // Offline, the request waits ("paused") instead of failing.
  const previewFailed =
    debouncedPreview.hasContent && (previewQuery.isError || previewQuery.fetchStatus === "paused");
  const preview = debouncedPreview.hasContent && !previewFailed ? previewQuery.data : undefined;
  const isPreviewStale =
    !previewFailed &&
    (previewPayloadKey !== debouncedPreviewKey ||
      (debouncedPreview.hasContent && previewQuery.isFetching));
  const hasIncompleteLine =
    previewInput.hasInvalidLineInput ||
    (previewInput.hasContent && previewInput.skippedLineCount > 0);

  const hasChanges = form.formState.isDirty;
  const leave = useBlocker({
    shouldBlockFn: ({ current, next }) => hasChanges && current.pathname !== next.pathname,
    enableBeforeUnload: () => hasChanges,
    withResolver: true,
  });

  const isWide = useMediaQuery("(min-width: 80rem)");
  const [headerSentinel, isHeaderStuck] = useIsStuck();
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!summary.notice) return;
    formRef.current
      ?.querySelector('[data-slot="error-summary"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [summary.notice]);

  const handleMutationError = (error: unknown) => {
    const problem = problemOf(error);
    const fields = applyFieldErrors(error, form.setError);
    if (fields.length > 0) {
      setSummary({ items: toSummary(fields) });
    } else if (isEditing && problem?.code === "INSUFFICIENT_CNY_BALANCE") {
      setSummary({
        notice: {
          kind: "problem",
          title: "Not enough CNY balance.",
          description: "Cancel this order, add a top-up, and enter it again to raise the total.",
        },
        offerTopup: false,
      });
    } else {
      setSummary({
        notice: problemNotice(error, "form"),
        offerTopup: !isEditing && problem?.code === "INSUFFICIENT_CNY_BALANCE",
      });
    }
  };

  const createMutation = useCreateChinaOrder({
    mutation: {
      onSuccess: async (created) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() }),
        ]);
        await onSaved(created.id);
      },
      onError: handleMutationError,
    },
  });

  const updateMutation = useUpdateChinaOrder({
    mutation: {
      onSuccess: async (updated) => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetChinaOrderQueryKey(updated.id) }),
          queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() }),
        ]);
        await onSaved(updated.id);
      },
      onError: handleMutationError,
    },
  });

  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const totalHint = previewFailed
    ? "Couldn't update the total."
    : previewInput.hasInvalidShipping
      ? "Total isn't complete. Check the China shipping amount."
      : hasIncompleteLine
        ? "Total isn't complete. Check each quantity and price."
        : `Check it matches ${formatChinaPlatform(selectedPlatform)}.`;

  const handlePlatformChange = (next: ChinaPlatform) => {
    if (isEditing) return;
    form.setValue("platform", next, { shouldDirty: true });
    // Clear selected product links since links belong to a specific platform.
    const currentItems = form.getValues("items");
    currentItems.forEach((line, index) => {
      if (line.productLinkId) {
        form.setValue(`items.${index}.productLinkId`, "", { shouldDirty: true });
        form.setValue(`items.${index}.productLinkUrl`, "", { shouldDirty: true });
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

  const onInvalid = (errors: FieldErrors<ChinaOrderFormValues>) => {
    const items: ErrorSummaryItem[] = [];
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
        const variantError = rowErr.variantId ?? rowErr.isChangingVariant;
        if (variantError?.message) {
          items.push({
            id: fieldId(`items.${index}.variantId`),
            message: `Line ${index + 1}: ${String(variantError.message)}`,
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

  const submitForm = form.handleSubmit(onSubmit, onInvalid);

  const displayedTotalCny = previewFailed
    ? undefined
    : (preview?.totalCny ?? (isEditing ? order?.totalCny : undefined));
  const displayedSubtotalCny = previewFailed
    ? undefined
    : (preview?.subtotalCny ?? (isEditing ? order?.subtotalCny : undefined));
  const displayedShippingCny = previewFailed
    ? undefined
    : (preview?.chinaShippingCny ?? (isEditing ? (order?.chinaShippingCny ?? "0.00") : undefined));
  const displayedTotalUsd = previewFailed
    ? null
    : (preview?.totalUsd ?? (isEditing ? order?.totalUsd : null));
  const displayedRate =
    preview?.rate ?? (isEditing ? order?.cnyPerUsd : (balance?.averageRate ?? null));
  const displayedCurrentBalance = preview?.currentCnyBalance ?? balance?.cnyBalance;
  const displayedRemainingBalance = previewFailed ? undefined : preview?.remainingCnyBalance;
  const totalIncreaseLocked = preview?.totalIncreaseLocked ?? order?.totalIncreaseLocked ?? false;
  const hasShortfall = preview != null && !preview.hasEnoughBalance;

  const detailsCard = (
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
              <FieldLabel htmlFor={fieldId("platformOrderNo")}>Platform order number</FieldLabel>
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
  );

  const linesCard = (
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
    </Card>
  );

  const summaryPanel = (
    <Card>
      <CardHeader>
        <CardTitle>Order summary</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <RefetchDim isStale={isPreviewStale}>
          <div className="flex flex-col gap-4">
            <dl className="flex flex-col gap-2 type-body-sm tabular-nums">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">Items</dt>
                <dd className="text-ink">
                  {displayedSubtotalCny ? formatCny(displayedSubtotalCny) : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">China shipping</dt>
                <dd className="text-ink">
                  {displayedShippingCny ? formatCny(displayedShippingCny) : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4 border-t border-line pt-2">
                <dt className="type-label text-ink">Order total</dt>
                <dd className="type-section-title text-ink">
                  {displayedTotalCny ? formatCny(displayedTotalCny) : "—"}
                </dd>
              </div>
            </dl>

            <p className="type-caption text-ink-muted">{totalHint}</p>

            <dl className="flex flex-col gap-2 border-t border-line pt-4 type-body-sm tabular-nums">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">USD cost</dt>
                <dd className="text-ink">
                  {displayedTotalUsd ? formatUsd(displayedTotalUsd) : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">{isEditing ? "Fixed rate" : "Average rate"}</dt>
                <dd className="text-ink">{displayedRate ?? "—"}</dd>
              </div>
              <p className="type-caption text-ink-muted">
                {isEditing
                  ? "This order keeps its original CNY/USD rate."
                  : displayedRate
                    ? "Locked when you save."
                    : "Add a top-up to set the rate."}
              </p>
            </dl>

            <dl className="flex flex-col gap-2 border-t border-line pt-4 type-body-sm tabular-nums">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">Current CNY balance</dt>
                <dd className="text-ink">
                  {displayedCurrentBalance ? formatCny(displayedCurrentBalance) : "—"}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-ink-muted">Balance after order</dt>
                <dd className={cn("font-semibold", hasShortfall ? "text-danger" : "text-ink")}>
                  {displayedRemainingBalance ? formatCny(displayedRemainingBalance) : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </RefetchDim>

        {isEditing && totalIncreaseLocked && (
          <Callout tone="quiet">
            <LockIcon strokeWidth={2} aria-hidden="true" />
            <CalloutTitle>Total can&apos;t go up</CalloutTitle>
            <CalloutDescription>
              A top-up or another order changed the CNY balance after this order. You can keep or
              lower the total, or cancel this order and enter it again.
            </CalloutDescription>
          </Callout>
        )}

        {hasShortfall && (
          <Callout tone="warning">
            <NoticeIcon kind="problem" strokeWidth={2} />
            <CalloutTitle>Not enough CNY balance</CalloutTitle>
            <CalloutDescription>
              {preview.shortfallCny
                ? `Short by ${formatCny(preview.shortfallCny)}. `
                : "Your balance is too low. "}
              {isEditing
                ? "Cancel this order, add a top-up, and enter it again to raise the total."
                : "Add a CNY top-up before saving."}
            </CalloutDescription>
          </Callout>
        )}

        {previewQuery.isError && (
          <p className="type-caption text-ink-muted">
            Could not refresh the preview right now. Saving still checks your balance on the server.
          </p>
        )}
      </CardContent>

      {!isEditing && (
        <CardFooter className="justify-start">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setTopupDialogOpen(true)}
          >
            <WalletIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Add top-up
          </Button>
        </CardFooter>
      )}
    </Card>
  );

  return (
    <>
      <form
        ref={formRef}
        noValidate
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          if (event.target !== event.currentTarget) return;
          void submitForm(event);
        }}
        className="flex flex-col gap-4"
      >
        <div className="relative">
          {order ? (
            <Link
              to="/buying/orders/$id"
              params={{ id: String(order.id) }}
              className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
            >
              <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Back to order
            </Link>
          ) : (
            <Link
              to="/buying/orders"
              className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
            >
              <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Back to China orders
            </Link>
          )}
          <div
            ref={headerSentinel}
            aria-hidden="true"
            className="absolute inset-x-0 -bottom-4 h-px"
          />
        </div>

        {/* From lg the header sticks, with total, Cancel and Save. Below lg, total and Save pin
            to the bottom and the tab bar hides; the back link above cancels. */}
        <header
          data-slot="form-header"
          className={cn(
            "-mx-4 flex items-center justify-between gap-4 border-b border-transparent bg-surface-sunken px-4 md:-mx-8 md:px-8 lg:sticky lg:top-0 lg:z-10 lg:min-h-topbar lg:py-2",
            isHeaderStuck && "lg:border-line",
          )}
        >
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="type-page-title text-balance wrap-anywhere text-ink">
              {isEditing ? "Edit China order" : "New China order"}
            </h1>
          </div>

          <div
            data-slot="pinned-actions"
            className="fixed inset-x-0 bottom-0 z-30 bg-surface-raised pb-safe shadow-sheet lg:static lg:z-auto lg:shrink-0 lg:bg-transparent lg:pb-0 lg:shadow-none"
          >
            <div className="flex items-center gap-3 px-4 py-3 lg:gap-4 lg:p-0">
              <div className="min-w-0 flex-1 lg:flex-none lg:text-right">
                <RefetchDim isStale={isPreviewStale}>
                  <p className="type-label text-ink tabular-nums">
                    {displayedTotalCny ? `Total ${formatCny(displayedTotalCny)}` : "Total —"}
                  </p>
                </RefetchDim>
                <p className="type-caption text-ink-muted">{totalHint}</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={isSubmitting}
                onClick={onCancel}
                className="hidden lg:inline-flex"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSubmitting}
                className="shrink-0 max-lg:active:not-disabled:scale-98"
              >
                {isSubmitting ? "Saving…" : isEditing ? "Save changes" : "Save order"}
              </Button>
            </div>
          </div>
        </header>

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

        {isWide ? (
          <div className="grid grid-cols-[minmax(0,1fr)_var(--spacing-side-panel)] items-start gap-4">
            <div className="flex min-w-0 flex-col gap-4">
              {detailsCard}
              {linesCard}
            </div>
            <div className="flex min-w-0 flex-col gap-4">{summaryPanel}</div>
          </div>
        ) : (
          <>
            {detailsCard}
            {linesCard}
            {summaryPanel}
          </>
        )}
      </form>

      <Dialog
        open={leave.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) leave.reset?.();
        }}
      >
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Leave without saving?</DialogTitle>
            <DialogDescription>The changes you made on this page will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => leave.reset?.()}>
              Stay
            </Button>
            <Button type="button" variant="danger" onClick={() => leave.proceed?.()}>
              Leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CnyTopupDialog
        open={topupDialogOpen}
        onOpenChange={setTopupDialogOpen}
        onSaved={() => {
          if (summary.offerTopup) {
            setSummary({});
          }
        }}
      />
    </>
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
  const savedLinkUrl = useWatch({ control: form.control, name: `items.${index}.productLinkUrl` });

  const [variantQuery, setVariantQuery] = useState("");
  const debouncedVariantQuery = useDebouncedValue(variantQuery.trim(), VARIANT_SEARCH_DEBOUNCE_MS);
  const isChangingVariant = useWatch({
    control: form.control,
    name: `items.${index}.isChangingVariant`,
  });
  const pickingVariant = variantId <= 0 || isChangingVariant;

  const searchQuery = useSearchStaffVariants(
    { q: debouncedVariantQuery || undefined, page: 0, size: 12 },
    { query: { enabled: pickingVariant } },
  );

  const linksQuery = useListProductLinks(productId, {
    query: { enabled: productId > 0 },
  });

  const matchingLinks = useMemo(
    () =>
      (linksQuery.data?.items ?? [])
        .filter(
          (link) =>
            link.platform === platform &&
            (link.variantId === null ||
              link.variantId === undefined ||
              link.variantId === variantId),
        )
        .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)),
    [linksQuery.data?.items, platform, variantId],
  );

  const rowErrors = form.formState.errors.items?.[index];
  const variantError = rowErrors?.variantId ?? rowErrors?.isChangingVariant;

  const setChangingVariant = (isChanging: boolean) => {
    form.setValue(`items.${index}.isChangingVariant`, isChanging);
    form.clearErrors(`items.${index}.isChangingVariant`);
    setVariantQuery("");
  };

  const selectVariant = (choice: VariantSearchItem) => {
    const isSameVariant = choice.variantId === variantId;
    form.setValue(`items.${index}.variantId`, choice.variantId, {
      shouldValidate: true,
      shouldDirty: !isSameVariant,
    });
    form.setValue(`items.${index}.productId`, choice.productId, { shouldDirty: !isSameVariant });
    form.setValue(`items.${index}.productName`, choice.productName, {
      shouldDirty: !isSameVariant,
    });
    form.setValue(`items.${index}.variantLabel`, choice.variantLabel ?? "", {
      shouldDirty: !isSameVariant,
    });
    if (!isSameVariant) {
      form.setValue(`items.${index}.productLinkId`, "", { shouldDirty: true });
      form.setValue(`items.${index}.productLinkUrl`, "", { shouldDirty: true });
    }
    setChangingVariant(false);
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

      <Field data-invalid={variantError ? "true" : undefined}>
        <FieldLabel htmlFor={fieldId(`items.${index}.variantId`)}>Variant</FieldLabel>
        {!pickingVariant ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-raised px-3 py-2">
            <div className="min-w-0 flex-1 wrap-anywhere">
              <p className="type-label text-ink">{productName}</p>
              <p className="type-caption text-ink-muted">{variantLabel}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={disabled}
              onClick={() => setChangingVariant(true)}
              className="shrink-0"
            >
              Change
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <SearchIcon
                  aria-hidden="true"
                  strokeWidth={2}
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
                />
                <Input
                  id={fieldId(`items.${index}.variantId`)}
                  value={variantQuery}
                  onChange={(event) => setVariantQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                    }
                  }}
                  placeholder="Search by product or variant name"
                  className="pl-10"
                  disabled={disabled}
                />
              </div>
              {variantId > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={disabled}
                  onClick={() => setChangingVariant(false)}
                >
                  Cancel
                </Button>
              )}
            </div>
            <div className="max-h-48 overflow-y-auto rounded-md border border-line bg-surface-raised">
              {searchQuery.isPending ? (
                <p className="px-3 py-2 type-body-sm text-ink-muted">Searching variants…</p>
              ) : searchQuery.isError ? (
                <div className="flex items-center justify-between gap-3 px-3 py-2">
                  <p className="type-body-sm text-danger">Could not load variants.</p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => void searchQuery.refetch()}
                  >
                    Try again
                  </Button>
                </div>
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
                        <span className="min-w-0 wrap-anywhere">
                          <span className="block type-label text-ink">{choice.productName}</span>
                          <span className="block type-caption text-ink-muted">
                            {choice.variantLabel}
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
        <FieldError>{variantError?.message}</FieldError>
      </Field>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Field data-invalid={rowErrors?.quantity ? "true" : undefined}>
          <FieldLabel htmlFor={fieldId(`items.${index}.quantity`)}>Quantity</FieldLabel>
          <Input
            id={fieldId(`items.${index}.quantity`)}
            inputMode="numeric"
            max={MAX_LINE_QUANTITY}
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
          {productId > 0 && linksQuery.isError ? (
            <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface-raised px-3 py-2">
              <p className="type-body-sm text-danger">Could not load product links.</p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => void linksQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : (
            <Controller
              control={form.control}
              name={`items.${index}.productLinkId`}
              render={({ field }) => {
                const hasSavedFallback =
                  field.value.length > 0 &&
                  !matchingLinks.some((link) => String(link.id) === field.value);

                return (
                  <Select
                    id={fieldId(`items.${index}.productLinkId`)}
                    name={field.name}
                    ref={field.ref}
                    value={field.value}
                    onBlur={field.onBlur}
                    onChange={(event) => {
                      const nextId = event.target.value;
                      field.onChange(nextId);
                      const matched = matchingLinks.find((link) => String(link.id) === nextId);
                      form.setValue(`items.${index}.productLinkUrl`, matched?.url ?? "", {
                        shouldDirty: false,
                      });
                    }}
                    disabled={disabled || productId <= 0}
                  >
                    <option value="">
                      {productId <= 0
                        ? "Pick a variant first"
                        : linksQuery.isPending
                          ? "Loading links…"
                          : matchingLinks.length === 0
                            ? "No links for this platform"
                            : "No link selected"}
                    </option>
                    {hasSavedFallback && (
                      <option value={field.value}>
                        {savedLinkUrl ? formatDisplayUrl(savedLinkUrl) : "Saved link"}
                      </option>
                    )}
                    {matchingLinks.map((link) => (
                      <option key={link.id} value={String(link.id)}>
                        {link.isCurrent ? "" : "[Replaced] "}
                        {formatDisplayUrl(link.url)}
                      </option>
                    ))}
                  </Select>
                );
              }}
            />
          )}
        </Field>
      </div>
    </div>
  );
}
