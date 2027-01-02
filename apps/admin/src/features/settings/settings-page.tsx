import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStoreSettingsQueryKey,
  problemNotice,
  useGetStoreSettings,
  useUpdateStoreSetting,
  type ProblemNotice,
  type SettingKey,
  type StoreSetting,
} from "@solid-tech/api-client";
import { UpdateStoreSettingRequest } from "@solid-tech/api-client/zod";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { FieldError } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { LoadError } from "@/components/load-error";
import { SettingsHeader } from "@/components/settings-header";
import { formatShopDateTime } from "@/lib/phnom-penh-time";
import { cn } from "@/lib/utils";

type SettingKind = "integer" | "time" | "money";

interface SettingMeta {
  key: SettingKey;
  label: string;
  beforeInput: string;
  afterInput: string;
  why: string;
  kind: SettingKind;
  min?: number;
  max?: number;
  inputMode: "numeric" | "decimal" | "text";
  placeholder: string;
}

interface SettingSection {
  id: string;
  title: string;
  keys: readonly SettingKey[];
}

const SETTING_META: Record<SettingKey, SettingMeta> = {
  exchange_rate: {
    key: "exchange_rate",
    label: "Exchange rate",
    beforeInput: "Convert USD to KHR at",
    afterInput: "riel per $1",
    why: "Applies to new orders. Old orders and their payments keep the rate they were created with.",
    kind: "integer",
    min: 3_500,
    max: 4_500,
    inputMode: "numeric",
    placeholder: "4100",
  },
  reservation_minutes: {
    key: "reservation_minutes",
    label: "Website reservation",
    beforeInput: "Hold website orders for",
    afterInput: "minutes",
    why: "New website orders reserve stock for this long while waiting for payment.",
    kind: "integer",
    min: 1,
    max: 1_440,
    inputMode: "numeric",
    placeholder: "30",
  },
  acknowledged_hold_until: {
    key: "acknowledged_hold_until",
    label: "Acknowledged hold",
    beforeInput: "Keep acknowledged orders held until",
    afterInput: "each day",
    why: "Once staff acknowledge an order, its stock hold stays until this time (24-hour HH:MM).",
    kind: "time",
    inputMode: "text",
    placeholder: "19:30",
  },
  business_day_cutoff: {
    key: "business_day_cutoff",
    label: "Business-day cutoff",
    beforeInput: "Count delivery orders placed after",
    afterInput: "in the next day",
    why: "Reports group sales by business day. Existing orders keep their saved business date.",
    kind: "time",
    inputMode: "text",
    placeholder: "19:30",
  },
  courier_return_days: {
    key: "courier_return_days",
    label: "Returned by courier",
    beforeInput: "Allow courier returns up to",
    afterInput: "days after hand-off",
    why: "Staff can still mark a handed-off parcel as returned by courier within this window.",
    kind: "integer",
    min: 0,
    max: 365,
    inputMode: "numeric",
    placeholder: "7",
  },
  change_of_mind_days: {
    key: "change_of_mind_days",
    label: "Change of mind",
    beforeInput: "Allow like-new exchanges up to",
    afterInput: "days after purchase",
    why: "Customers can exchange an unopened or like-new item within this many days.",
    kind: "integer",
    min: 0,
    max: 365,
    inputMode: "numeric",
    placeholder: "3",
  },
  exchange_fee: {
    key: "exchange_fee",
    label: "Exchange fee",
    beforeInput: "Charge a",
    afterInput: "USD fee on change-of-mind exchanges",
    why: "Applies to new change-of-mind exchanges only. Past returns keep the fee charged then.",
    kind: "money",
    inputMode: "decimal",
    placeholder: "2.00",
  },
  low_stock_threshold: {
    key: "low_stock_threshold",
    label: "Low stock threshold",
    beforeInput: "Mark items low at or below",
    afterInput: "available units",
    why: "Used for any product that doesn't have its own low stock number set (0 or more).",
    kind: "integer",
    min: 0,
    max: 10_000,
    inputMode: "numeric",
    placeholder: "3",
  },
};

const SECTIONS: readonly SettingSection[] = [
  { id: "money", title: "Money & exchange", keys: ["exchange_rate"] },
  {
    id: "orders",
    title: "Orders & holds",
    keys: ["reservation_minutes", "acknowledged_hold_until", "business_day_cutoff"],
  },
  {
    id: "returns",
    title: "Returns & exchanges",
    keys: ["courier_return_days", "change_of_mind_days", "exchange_fee"],
  },
  { id: "stock", title: "Stock", keys: ["low_stock_threshold"] },
];

const INTEGER_RE = /^\d+$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MONEY_RE = /^\d{1,8}(\.\d{1,2})?$/;
const MONEY_FORMAT_RE = /^\d+(\.\d{1,2})?$/;

function buildSettingSchema(meta: SettingMeta) {
  return UpdateStoreSettingRequest.extend({
    value: z.string().superRefine((raw, ctx) => {
      const value = raw.trim();
      if (!value) {
        ctx.addIssue({ code: "custom", message: "Enter a value." });
        return;
      }
      if (meta.kind === "integer") {
        if (!INTEGER_RE.test(value)) {
          ctx.addIssue({ code: "custom", message: "Enter a whole number." });
          return;
        }
        const num = Number(value);
        if (meta.min !== undefined && num < meta.min) {
          ctx.addIssue({ code: "custom", message: `Enter ${meta.min} or more.` });
        } else if (meta.max !== undefined && num > meta.max) {
          ctx.addIssue({ code: "custom", message: `Enter ${meta.max} or less.` });
        }
      } else if (meta.kind === "time") {
        if (!TIME_RE.test(value)) {
          ctx.addIssue({ code: "custom", message: "Use 24-hour HH:MM time (e.g. 19:30)." });
        }
      } else if (meta.kind === "money") {
        if (!MONEY_FORMAT_RE.test(value)) {
          ctx.addIssue({ code: "custom", message: "Enter a USD amount (up to 2 decimals)." });
        } else if (!MONEY_RE.test(value)) {
          ctx.addIssue({ code: "custom", message: "Enter 99,999,999.99 or less." });
        }
      }
    }),
  });
}

const SETTING_SCHEMAS: Record<SettingKey, ReturnType<typeof buildSettingSchema>> = {
  exchange_rate: buildSettingSchema(SETTING_META.exchange_rate),
  reservation_minutes: buildSettingSchema(SETTING_META.reservation_minutes),
  acknowledged_hold_until: buildSettingSchema(SETTING_META.acknowledged_hold_until),
  business_day_cutoff: buildSettingSchema(SETTING_META.business_day_cutoff),
  courier_return_days: buildSettingSchema(SETTING_META.courier_return_days),
  change_of_mind_days: buildSettingSchema(SETTING_META.change_of_mind_days),
  exchange_fee: buildSettingSchema(SETTING_META.exchange_fee),
  low_stock_threshold: buildSettingSchema(SETTING_META.low_stock_threshold),
};

type SettingFormValues = { value: string };

export function SettingsPage() {
  const settingsQuery = useGetStoreSettings();
  const hasData = settingsQuery.data !== undefined;
  const byKey = new Map<SettingKey, StoreSetting>(
    (settingsQuery.data ?? []).map((item) => [item.key, item]),
  );

  return (
    <div className="flex flex-col gap-4">
      <SettingsHeader />

      <div className="flex items-start gap-6">
        <nav
          aria-label="Settings sections"
          className="sticky top-6 hidden w-46 shrink-0 flex-col gap-1 xl:flex"
        >
          {SECTIONS.map((section) => (
            <a
              key={section.id}
              href={`#${section.id}`}
              className="flex h-control-md items-center rounded-md px-3 type-label text-ink-muted hover:bg-shelf hover:text-ink"
            >
              {section.title}
            </a>
          ))}
        </nav>

        <div className="flex min-w-0 max-w-180 flex-1 flex-col gap-4">
          {settingsQuery.isError && (
            <Card>
              <LoadError
                error={settingsQuery.error}
                isStale={hasData}
                isRetrying={settingsQuery.isFetching}
                onRetry={() => void settingsQuery.refetch()}
              />
            </Card>
          )}

          {settingsQuery.isError && !hasData ? null : !hasData ? (
            <SettingsSkeleton />
          ) : (
            <>
              {SECTIONS.map((section) => (
                <Card key={section.id} id={section.id} className="scroll-mt-6">
                  <CardHeader className="border-b border-line py-4">
                    <CardTitle>{section.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="divide-y divide-line p-0">
                    {section.keys.map((key) => {
                      const setting = byKey.get(key);
                      if (!setting) return null;
                      return <SettingRow key={key} setting={setting} meta={SETTING_META[key]} />;
                    })}
                  </CardContent>
                </Card>
              ))}

              <Card>
                <CardFooter className="justify-start py-4">
                  <p className="type-body-sm text-pretty text-ink-muted">
                    New orders and returns use the latest value saved here. Earlier orders keep the
                    values recorded when they were created.
                  </p>
                </CardFooter>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SettingRow({ setting, meta }: { setting: StoreSetting; meta: SettingMeta }) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const schema = SETTING_SCHEMAS[meta.key];
  const inputId = `setting-${meta.key}`;

  const form = useForm<SettingFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { value: setting.value },
  });

  useEffect(() => {
    if (form.formState.isDirty) {
      // Keeps what the admin is typing, and compares it with the newest saved value.
      form.resetDefaultValues({ value: setting.value });
    } else {
      form.reset({ value: setting.value });
    }
  }, [setting.value, form]);

  const updateMutation = useUpdateStoreSetting({
    mutation: {
      onSuccess: (updated) => {
        form.reset({ value: updated.value });
        queryClient.setQueryData<StoreSetting[]>(getGetStoreSettingsQueryKey(), (settings) =>
          settings?.map((item) => (item.key === updated.key ? updated : item)),
        );
        void queryClient.invalidateQueries({ queryKey: getGetStoreSettingsQueryKey() });
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: fields.map(({ message }) => ({ id: inputId, message })) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const isDirty = form.formState.isDirty;
  const fieldError = form.formState.errors.value?.message;
  const descriptionId = `setting-${meta.key}-why`;
  const { ref: registerRef, ...registerProps } = form.register("value", {
    onChange: (event) => {
      // Back to the saved value: nothing is left to fix or to send again.
      if (event.target.value === setting.value) setSummary({});
    },
  });

  const onSubmit = form.handleSubmit(
    (values) => {
      setSummary({});
      updateMutation.mutate({
        key: meta.key,
        data: { value: values.value.trim() },
      });
    },
    (errors) => setSummary({ items: [{ id: inputId, message: errors.value?.message ?? "" }] }),
  );

  const changedLine = setting.updatedByName
    ? `Last changed by ${setting.updatedByName} · ${formatShopDateTime(setting.updatedAt)}`
    : `Default value · ${formatShopDateTime(setting.updatedAt)}`;

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className={cn("flex flex-col gap-3 p-4 md:p-5", isDirty && "bg-primary-soft")}
    >
      <ErrorSummary {...summary}>
        {summary.notice?.kind === "offline" && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              // This button goes away when the save starts, so focus moves to the input first.
              inputRef.current?.focus();
              void onSubmit();
            }}
          >
            Try again
          </Button>
        )}
      </ErrorSummary>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 type-body text-ink">
          <label htmlFor={inputId} className="font-medium text-ink">
            {meta.beforeInput}
          </label>
          <Input
            id={inputId}
            type="text"
            inputMode={meta.inputMode}
            placeholder={meta.placeholder}
            readOnly={updateMutation.isPending}
            aria-describedby={descriptionId}
            aria-invalid={Boolean(fieldError)}
            {...registerProps}
            ref={(node) => {
              registerRef(node);
              inputRef.current = node;
            }}
            className={cn(
              "text-center font-bold! tabular-nums",
              meta.kind === "time" ? "w-28" : "w-24",
              isDirty && "border-primary",
            )}
          />
          <span className="font-medium text-ink">{meta.afterInput}</span>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && <Badge tone="neutral">Not saved</Badge>}
          {isDirty && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={updateMutation.isPending}
              onClick={() => {
                setSummary({});
                form.reset({ value: setting.value });
                inputRef.current?.focus();
              }}
            >
              Reset
            </Button>
          )}
          <Button
            type="submit"
            size="sm"
            variant={isDirty ? "primary" : "secondary"}
            disabled={!isDirty || updateMutation.isPending}
            focusableWhenDisabled
            aria-busy={updateMutation.isPending}
          >
            {updateMutation.isPending ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>

      {fieldError && <FieldError>{fieldError}</FieldError>}

      <div className="flex flex-col gap-1">
        <p id={descriptionId} className="type-body-sm text-pretty text-ink-muted">
          {meta.why}
        </p>
        <p className="type-caption wrap-anywhere text-ink-faint">{changedLine}</p>
      </div>
    </form>
  );
}

function SettingsSkeleton() {
  return (
    <Card aria-label="Loading store settings…">
      <CardHeader className="border-b border-line py-4">
        <Skeleton className="h-5 w-40" />
      </CardHeader>
      <CardContent className="flex flex-col gap-4 p-5">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </CardContent>
    </Card>
  );
}
