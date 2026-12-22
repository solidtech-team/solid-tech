import type { ProductVariantSummary } from "@solid-tech/api-client";
import { MoneyRegExp } from "@solid-tech/api-client/zod";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import { Card, CardContent, CardHeader, CardTitle } from "@solid-tech/ui/components/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { Select } from "@solid-tech/ui/components/select";
import { AlertTriangleIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import type { KeyboardEvent } from "react";
import { formatCount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

export const MAX_PRODUCT_OPTIONS = 10;
export const MAX_OPTION_VALUES = 50;
export const MAX_PRODUCT_VARIANTS = 100;

export interface OptionDraft {
  id: string;
  /** Saved option row key (e.g. `opt-11`) when an unsaved option matches a removed saved option. */
  keyId?: string;
  name: string;
  values: string[];
  saved?: boolean;
  /** Value of a newly added option that keeps existing stock when editing a stocked product. */
  existingStockValue?: string;
}

export interface VariantSelectionDraft {
  optionId: string;
  optionName: string;
  value: string;
}

export interface VariantRowDraft {
  key: string;
  label: string;
  optionValues: VariantSelectionDraft[];
  price: string;
  stockOnHand: number;
  existingId?: number;
  isArchived?: boolean;
}

export function normalizeKey(text: string): string {
  return text.trim().toLowerCase();
}

export function combinationKey(selections: VariantSelectionDraft[]): string {
  return selections
    .map((sel) => `${sel.optionId}=${normalizeKey(sel.value)}`)
    .sort()
    .join("|");
}

export function countCombinations(options: OptionDraft[]): number {
  if (options.length === 0) return 0;
  let total = 1;
  for (const option of options) {
    if (option.values.length === 0) return 0;
    total *= option.values.length;
    if (total > MAX_PRODUCT_VARIANTS + 1) return total;
  }
  return total;
}

export interface BuildVariantRowsOptions {
  fallbackPrice?: string;
  hydratedRows?: VariantRowDraft[];
  legacyDefaultVariant?: { id: number; price: string; stockOnHand: number };
}

/**
 * Generates every Cartesian combination for the given options in option order, carrying over
 * previously typed prices and existing variant metadata (id, read-only stock) when keys match
 * or when a newly added option carries existing stock via `existingStockValue`.
 */
export function buildVariantRows(
  options: OptionDraft[],
  previousRows: VariantRowDraft[],
  config: BuildVariantRowsOptions = {},
): VariantRowDraft[] {
  const { fallbackPrice = "", hydratedRows = [], legacyDefaultVariant } = config;
  const readyOptions = options
    .map((opt) => ({
      id: opt.keyId ?? opt.id,
      name: opt.name.trim(),
      saved: Boolean(opt.saved),
      values: opt.values.map((v) => v.trim()).filter((v) => v.length > 0),
      existingStockValue: opt.existingStockValue?.trim(),
    }))
    .filter((opt) => opt.name.length > 0 && opt.values.length > 0);

  if (readyOptions.length !== options.length || readyOptions.length === 0) {
    return [];
  }

  const total = countCombinations(options);
  if (total === 0 || total > MAX_PRODUCT_VARIANTS) {
    return [];
  }

  const prevByKey = new Map(previousRows.map((row) => [row.key, row]));
  const hydratedByKey = new Map(hydratedRows.map((row) => [row.key, row]));

  const savedOptionIds = new Set(hydratedRows[0]?.optionValues.map((sel) => sel.optionId) ?? []);
  const newlyAddedOptions = readyOptions.filter((opt) => !opt.saved && !savedOptionIds.has(opt.id));
  const newOptionIdSet = new Set(newlyAddedOptions.map((opt) => opt.id));
  const resolvedStockValueByNewOptionId = new Map<string, string>();
  for (const opt of newlyAddedOptions) {
    if (
      opt.existingStockValue &&
      opt.values.some((v) => normalizeKey(v) === normalizeKey(opt.existingStockValue!))
    ) {
      resolvedStockValueByNewOptionId.set(opt.id, normalizeKey(opt.existingStockValue));
    } else if (opt.values.length === 1) {
      resolvedStockValueByNewOptionId.set(opt.id, normalizeKey(opt.values[0]));
    }
  }
  const canPromoteExistingVariants =
    newlyAddedOptions.length > 0 &&
    resolvedStockValueByNewOptionId.size === newlyAddedOptions.length &&
    (hydratedRows.length > 0 || legacyDefaultVariant != null);

  const findPromotedSource = (
    optionValues: VariantSelectionDraft[],
  ):
    | { existingId?: number; price: string; stockOnHand: number; isArchived?: boolean }
    | undefined => {
    if (!canPromoteExistingVariants) return undefined;
    const matchesExistingStockValues = optionValues.every((sel) => {
      if (!newOptionIdSet.has(sel.optionId)) return true;
      return resolvedStockValueByNewOptionId.get(sel.optionId) === normalizeKey(sel.value);
    });
    if (!matchesExistingStockValues) return undefined;
    if (hydratedRows.length > 0) {
      const baseKey = combinationKey(
        optionValues.filter((sel) => !newOptionIdSet.has(sel.optionId)),
      );
      const base = hydratedByKey.get(baseKey);
      return base
        ? {
            existingId: base.existingId,
            price: base.price,
            stockOnHand: base.stockOnHand,
            isArchived: base.isArchived,
          }
        : undefined;
    }
    if (legacyDefaultVariant != null) {
      return {
        existingId: legacyDefaultVariant.id,
        price: legacyDefaultVariant.price,
        stockOnHand: legacyDefaultVariant.stockOnHand,
      };
    }
    return undefined;
  };

  const findBaseSourcePrice = (optionValues: VariantSelectionDraft[]): string | undefined => {
    if (newlyAddedOptions.length === 0) return undefined;
    if (hydratedRows.length > 0) {
      const baseKey = combinationKey(
        optionValues.filter((sel) => !newOptionIdSet.has(sel.optionId)),
      );
      return hydratedByKey.get(baseKey)?.price;
    }
    return legacyDefaultVariant?.price;
  };

  const prevOptionIds = new Set(previousRows[0]?.optionValues.map((sel) => sel.optionId) ?? []);
  const nextOptionIds = new Set(readyOptions.map((opt) => opt.id));
  const savedByOptionId = new Map(readyOptions.map((opt) => [opt.id, opt.saved]));

  const prevValuesByOptionId = new Map<string, Set<string>>();
  for (const row of previousRows) {
    for (const sel of row.optionValues) {
      let seen = prevValuesByOptionId.get(sel.optionId);
      if (!seen) {
        seen = new Set<string>();
        prevValuesByOptionId.set(sel.optionId, seen);
      }
      seen.add(normalizeKey(sel.value));
    }
  }

  const addedOption =
    prevOptionIds.size > 0 &&
    nextOptionIds.size > prevOptionIds.size &&
    [...prevOptionIds].every((id) => nextOptionIds.has(id));
  const removedOption =
    prevOptionIds.size > 0 &&
    nextOptionIds.size < prevOptionIds.size &&
    [...nextOptionIds].every((id) => prevOptionIds.has(id));

  const collapsedByKey = new Map<string, VariantRowDraft[]>();
  if (removedOption) {
    for (const row of previousRows) {
      const projectedKey = combinationKey(
        row.optionValues.filter((sel) => nextOptionIds.has(sel.optionId)),
      );
      const bucket = collapsedByKey.get(projectedKey);
      if (bucket) {
        bucket.push(row);
      } else {
        collapsedByKey.set(projectedKey, [row]);
      }
    }
  }

  const unanimousPrice = (group: VariantRowDraft[]): string => {
    if (group.length === 0) return "";
    const prices = group.map((row) => row.price.trim());
    if (prices.some((p) => p.length === 0)) return "";
    return new Set(prices).size === 1 ? prices[0] : "";
  };

  const resolveNewPrice = (optionValues: VariantSelectionDraft[], key: string): string => {
    if (prevOptionIds.size === 0) {
      return fallbackPrice;
    }
    if (addedOption) {
      const parentKey = combinationKey(
        optionValues.filter((sel) => prevOptionIds.has(sel.optionId)),
      );
      return prevByKey.get(parentKey)?.price ?? "";
    }
    if (removedOption) {
      return unanimousPrice(collapsedByKey.get(key) ?? []);
    }

    const changedOptions = optionValues.filter(
      (sel) => !prevValuesByOptionId.get(sel.optionId)?.has(normalizeKey(sel.value)),
    );
    if (changedOptions.length !== 1) return "";
    const changedOptionId = changedOptions[0].optionId;
    if (savedByOptionId.get(changedOptionId)) return "";

    const siblings = previousRows.filter((row) =>
      optionValues.every(
        (sel) =>
          sel.optionId === changedOptionId ||
          row.optionValues.some(
            (prevSel) =>
              prevSel.optionId === sel.optionId &&
              normalizeKey(prevSel.value) === normalizeKey(sel.value),
          ),
      ),
    );
    return unanimousPrice(siblings);
  };

  const rows: VariantRowDraft[] = [];

  function walk(depth: number, acc: VariantSelectionDraft[]) {
    if (depth === readyOptions.length) {
      const optionValues = [...acc];
      const key = combinationKey(optionValues);
      const prev = prevByKey.get(key);
      const hydrated = hydratedByKey.get(key);
      const promoted = hydrated == null ? findPromotedSource(optionValues) : undefined;
      const stockOnHand = hydrated?.stockOnHand ?? promoted?.stockOnHand ?? 0;
      const existingId = hydrated?.existingId ?? promoted?.existingId;
      const isArchived = prev?.isArchived ?? hydrated?.isArchived ?? promoted?.isArchived ?? false;
      const price =
        prev?.price ??
        hydrated?.price ??
        promoted?.price ??
        findBaseSourcePrice(optionValues) ??
        resolveNewPrice(optionValues, key);

      rows.push({
        key,
        label: optionValues.map((sel) => sel.value).join(" / "),
        optionValues,
        price,
        stockOnHand,
        ...(existingId != null ? { existingId } : {}),
        ...(isArchived ? { isArchived: true } : {}),
      });
      return;
    }
    const current = readyOptions[depth];
    for (const value of current.values) {
      acc.push({ optionId: current.id, optionName: current.name, value });
      walk(depth + 1, acc);
      acc.pop();
    }
  }

  walk(0, []);
  return rows;
}

export interface OptionsValidationResult {
  optionErrors: Record<number, string>;
  stockValueErrors: Record<number, string>;
  variantErrors: Record<number, string>;
  summaryErrors: { id: string; message: string }[];
}

export function validateOptionsAndVariants(
  options: OptionDraft[],
  variants: VariantRowDraft[],
  config: { requireExistingStockValue?: boolean } = {},
): OptionsValidationResult {
  const optionErrors: Record<number, string> = {};
  const stockValueErrors: Record<number, string> = {};
  const variantErrors: Record<number, string> = {};
  const summaryErrors: { id: string; message: string }[] = [];

  if (options.length === 0) {
    return { optionErrors, stockValueErrors, variantErrors, summaryErrors };
  }

  const seenOptionNames = new Set<string>();
  for (let i = 0; i < options.length; i++) {
    const trimmedName = options[i].name.trim();
    const inputId = `product-option-name-${i}`;
    if (trimmedName.length === 0) {
      const msg = "Enter an option name.";
      optionErrors[i] = msg;
      summaryErrors.push({ id: inputId, message: msg });
      continue;
    }
    if (trimmedName.length > 50) {
      const msg = "Enter an option name of up to 50 characters.";
      optionErrors[i] = msg;
      summaryErrors.push({ id: inputId, message: msg });
      continue;
    }
    const key = normalizeKey(trimmedName);
    if (seenOptionNames.has(key)) {
      const msg = `Option "${trimmedName}" is already listed.`;
      optionErrors[i] = msg;
      summaryErrors.push({ id: inputId, message: msg });
      continue;
    }
    seenOptionNames.add(key);

    if (options[i].values.length === 0) {
      const msg = `Add at least one value for ${trimmedName}.`;
      optionErrors[i] = msg;
      summaryErrors.push({ id: `product-option-value-${i}`, message: msg });
      continue;
    }

    if (config.requireExistingStockValue && !options[i].saved && options[i].values.length >= 2) {
      const chosen = options[i].existingStockValue?.trim() ?? "";
      const validChoice =
        chosen.length > 0 &&
        options[i].values.some((val) => normalizeKey(val) === normalizeKey(chosen));
      if (!validChoice) {
        const msg = `Pick which ${trimmedName} value has the current stock.`;
        stockValueErrors[i] = msg;
        summaryErrors.push({ id: `product-option-stock-value-${i}`, message: msg });
      }
    }
  }

  const total = countCombinations(options);
  if (total > MAX_PRODUCT_VARIANTS) {
    summaryErrors.push({
      id: "product-options-card",
      message: `Keep a product to ${MAX_PRODUCT_VARIANTS} variants or fewer.`,
    });
    return { optionErrors, stockValueErrors, variantErrors, summaryErrors };
  }

  for (let i = 0; i < variants.length; i++) {
    const trimmedPrice = variants[i].price.trim();
    const inputId = `product-variant-price-${i}`;
    if (trimmedPrice.length === 0) {
      const msg = `Enter a price for ${variants[i].label}.`;
      variantErrors[i] = msg;
      summaryErrors.push({ id: inputId, message: msg });
    } else if (!MoneyRegExp.test(trimmedPrice)) {
      const msg = `Enter a USD amount like 12.50 for ${variants[i].label}.`;
      variantErrors[i] = msg;
      summaryErrors.push({ id: inputId, message: msg });
    }
  }

  return { optionErrors, stockValueErrors, variantErrors, summaryErrors };
}

function stockBadgeTone(stockOnHand: number): {
  tone: "success" | "warning" | "danger";
  label: string;
} {
  if (stockOnHand >= 6) return { tone: "success", label: `${stockOnHand} on hand` };
  if (stockOnHand > 0) return { tone: "warning", label: `${stockOnHand} on hand` };
  return { tone: "danger", label: "0 on hand" };
}

const OPTION_PLACEHOLDERS = ["Color", "Length", "Size", "Switch", "Edition"];

export function ProductOptionsEditor({
  options,
  variants,
  optionsCardError,
  optionErrors,
  stockValueErrors,
  variantErrors,
  valueDrafts,
  valueDraftErrors,
  lockedOptionIds,
  lockedValuesByOptionId,
  isEditing,
  isProductArchived = false,
  hasExistingStock,
  isLegacyOptionless,
  extraArchivedVariants = [],
  onAddOption,
  onRenameOption,
  onRemoveOption,
  onChangeValueDraft,
  onCommitValueDraft,
  onRemoveValue,
  onChangeExistingStockValue,
  onChangeVariantPrice,
  onToggleVariantArchived,
}: {
  options: OptionDraft[];
  variants: VariantRowDraft[];
  optionsCardError?: string;
  optionErrors: Record<number, string>;
  stockValueErrors: Record<number, string>;
  variantErrors: Record<number, string>;
  valueDrafts: Record<string, string>;
  valueDraftErrors: Record<string, string>;
  lockedOptionIds: Set<string>;
  lockedValuesByOptionId: Map<string, Set<string>>;
  isEditing: boolean;
  isProductArchived?: boolean;
  hasExistingStock: boolean;
  isLegacyOptionless: boolean;
  extraArchivedVariants?: ProductVariantSummary[];
  onAddOption: () => void;
  onRenameOption: (index: number, name: string) => void;
  onRemoveOption: (index: number) => void;
  onChangeValueDraft: (optionId: string, value: string) => void;
  onCommitValueDraft: (optionIndex: number, optionId: string) => void;
  onRemoveValue: (optionIndex: number, valueIndex: number) => void;
  onChangeExistingStockValue: (optionIndex: number, value: string) => void;
  onChangeVariantPrice: (variantIndex: number, price: string) => void;
  onToggleVariantArchived?: (variantIndex: number) => void;
}) {
  const combinationTotal = countCombinations(options);
  const tooManyVariants = combinationTotal > MAX_PRODUCT_VARIANTS;
  const incompleteOptions = options.some(
    (opt) => opt.name.trim().length === 0 || opt.values.length === 0,
  );

  const handleValueKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    optionIndex: number,
    optionId: string,
  ) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      onCommitValueDraft(optionIndex, optionId);
    }
  };

  return (
    <>
      <Card id="product-options-card">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle>Options</CardTitle>
            <p className="type-body-sm text-pretty text-ink-muted">
              Every product needs at least one option, such as Color or Length.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={options.length >= MAX_PRODUCT_OPTIONS}
            onClick={onAddOption}
          >
            <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Add option
          </Button>
        </CardHeader>

        {options.length === 0 && (isLegacyOptionless || optionsCardError) && (
          <CardContent className="flex flex-col gap-3">
            {isLegacyOptionless && (
              <p className="type-body-sm text-pretty text-ink-muted">
                This product was saved without options. Add its first option before saving.
              </p>
            )}
            {optionsCardError && <FieldError errors={[{ message: optionsCardError }]} />}
          </CardContent>
        )}

        {options.length > 0 && (
          <CardContent className="flex flex-col gap-5">
            {options.map((option, optionIndex) => {
              const draft = valueDrafts[option.id] ?? "";
              const draftError = valueDraftErrors[option.id];
              const optError = optionErrors[optionIndex];
              const placeholder = OPTION_PLACEHOLDERS[optionIndex] ?? "Option";
              const isLastOption = options.length <= 1;
              const isOptionLockedByStock = Boolean(option.saved && lockedOptionIds.has(option.id));
              const optionRemoveReason = isLastOption
                ? "A product's last option can't be removed."
                : isOptionLockedByStock
                  ? "Can't remove while variants have stock."
                  : undefined;
              const lockedValues = option.saved ? lockedValuesByOptionId.get(option.id) : undefined;
              const hasLockedValues = Boolean(
                lockedValues && option.values.some((v) => lockedValues.has(normalizeKey(v))),
              );
              return (
                <div
                  key={option.id}
                  className="flex flex-col gap-4 rounded-md border border-line bg-surface-sunken p-4"
                >
                  <div
                    className={
                      option.saved
                        ? "flex items-center justify-between gap-3"
                        : "flex items-start justify-between gap-3"
                    }
                  >
                    {option.saved ? (
                      <div className="flex flex-col gap-1">
                        <span className="type-caption text-ink-muted">
                          Option {optionIndex + 1}
                        </span>
                        <p className="type-section-title text-ink">{option.name}</p>
                        {optionRemoveReason && (
                          <p className="type-caption text-ink-muted">{optionRemoveReason}</p>
                        )}
                        {optError && <FieldError errors={[{ message: optError }]} />}
                      </div>
                    ) : (
                      <Field className="flex-1" data-invalid={!!optError}>
                        <FieldLabel htmlFor={`product-option-name-${optionIndex}`}>
                          Option {optionIndex + 1} name
                        </FieldLabel>
                        <Input
                          id={`product-option-name-${optionIndex}`}
                          placeholder={placeholder}
                          autoComplete="off"
                          value={option.name}
                          aria-invalid={!!optError}
                          onChange={(event) => onRenameOption(optionIndex, event.target.value)}
                        />
                        {optionRemoveReason && (
                          <FieldDescription>{optionRemoveReason}</FieldDescription>
                        )}
                        {optError && <FieldError errors={[{ message: optError }]} />}
                      </Field>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={optionRemoveReason != null}
                      title={optionRemoveReason}
                      className={option.saved ? undefined : "mt-6"}
                      aria-label={`Remove option ${option.name || optionIndex + 1}`}
                      onClick={() => onRemoveOption(optionIndex)}
                    >
                      <Trash2Icon className="size-4" strokeWidth={2} aria-hidden="true" />
                      Remove
                    </Button>
                  </div>

                  <Field data-invalid={!!draftError}>
                    <FieldLabel htmlFor={`product-option-value-${optionIndex}`}>Values</FieldLabel>
                    {option.values.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {option.values.map((val, valueIndex) => {
                          const valueLockedByStock = Boolean(lockedValues?.has(normalizeKey(val)));
                          return (
                            <span
                              key={`${option.id}-${val}`}
                              className="inline-flex min-h-tap-target items-center gap-1 rounded-md border border-line bg-surface pl-3 pr-0 type-label text-ink"
                            >
                              <span>{val}</span>
                              <button
                                type="button"
                                disabled={valueLockedByStock}
                                title={
                                  valueLockedByStock
                                    ? `${val} has stock on hand and can't be removed.`
                                    : undefined
                                }
                                onClick={() => onRemoveValue(optionIndex, valueIndex)}
                                aria-label={
                                  valueLockedByStock
                                    ? `${val} has stock and can't be removed`
                                    : `Remove ${val} from ${option.name || `option ${optionIndex + 1}`}`
                                }
                                className="inline-flex size-tap-target items-center justify-center rounded-md text-ink-muted transition-control hover:bg-surface-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink-muted"
                              >
                                <XIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}
                    {hasLockedValues && (
                      <p className="type-caption text-ink-muted">
                        Values with stock on hand can&apos;t be removed.
                      </p>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Input
                        id={`product-option-value-${optionIndex}`}
                        placeholder={optionIndex === 0 ? "Black" : "1m"}
                        autoComplete="off"
                        value={draft}
                        aria-invalid={!!draftError}
                        onChange={(event) => onChangeValueDraft(option.id, event.target.value)}
                        onKeyDown={(event) => handleValueKeyDown(event, optionIndex, option.id)}
                        className="flex-1"
                      />
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={option.values.length >= MAX_OPTION_VALUES}
                        onClick={() => onCommitValueDraft(optionIndex, option.id)}
                      >
                        Add value
                      </Button>
                    </div>
                    <FieldDescription>
                      Press Enter after each value. Every combination gets its own price below.
                    </FieldDescription>
                    {draftError && <FieldError errors={[{ message: draftError }]} />}
                  </Field>

                  {isEditing &&
                    hasExistingStock &&
                    !option.saved &&
                    option.values.length > 0 &&
                    (option.values.length === 1 ? (
                      <p className="type-body-sm text-ink-muted">
                        Current stock will stay on{" "}
                        <span className="font-medium text-ink">{option.values[0]}</span>.
                      </p>
                    ) : (
                      <Field data-invalid={!!stockValueErrors[optionIndex]}>
                        <FieldLabel htmlFor={`product-option-stock-value-${optionIndex}`}>
                          Which {option.name.trim() || "value"} is the current stock?
                        </FieldLabel>
                        <Select
                          id={`product-option-stock-value-${optionIndex}`}
                          value={option.existingStockValue ?? ""}
                          aria-invalid={!!stockValueErrors[optionIndex]}
                          onChange={(event) =>
                            onChangeExistingStockValue(optionIndex, event.target.value)
                          }
                        >
                          <option value="">Pick a value</option>
                          {option.values.map((val) => (
                            <option key={val} value={val}>
                              {val}
                            </option>
                          ))}
                        </Select>
                        <FieldDescription>
                          Existing variants keep their stock on this value. Other values start at 0
                          stock.
                        </FieldDescription>
                        {stockValueErrors[optionIndex] && (
                          <FieldError errors={[{ message: stockValueErrors[optionIndex] }]} />
                        )}
                      </Field>
                    ))}
                </div>
              );
            })}
          </CardContent>
        )}
      </Card>

      {options.length > 0 && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-1">
              <CardTitle>Variants</CardTitle>
              <p className="type-body-sm text-pretty text-ink-muted">
                Set a USD sale price for each combination. Stock changes only through stock
                movements.
              </p>
            </div>
            {variants.length > 0 && (
              <span className="type-body-sm text-ink-muted tabular-nums">
                {variants.length} {variants.length === 1 ? "variant" : "variants"}
              </span>
            )}
          </CardHeader>

          <CardContent className="flex flex-col gap-4">
            {tooManyVariants ? (
              <Callout tone="danger">
                <AlertTriangleIcon strokeWidth={2} aria-hidden="true" />
                <CalloutTitle>Too many variants</CalloutTitle>
                <CalloutDescription>
                  These options create more than {MAX_PRODUCT_VARIANTS} variants. Remove an option
                  or value to stay at {MAX_PRODUCT_VARIANTS} or fewer.
                </CalloutDescription>
              </Callout>
            ) : incompleteOptions || variants.length === 0 ? (
              <p className="type-body-sm text-ink-muted">
                Name each option and add at least one value to generate its variants.
              </p>
            ) : (
              <div>
                <div
                  aria-hidden="true"
                  className="hidden items-center gap-6 border-b border-line pb-2 type-caption text-ink-muted md:flex"
                >
                  <span className="flex-1">Variant</span>
                  <span className="w-32 text-right">Price (USD)</span>
                  <span className="w-28">Stock</span>
                  {isEditing && onToggleVariantArchived && (
                    <span className="w-24 text-right">Action</span>
                  )}
                </div>
                <ul className="divide-y divide-line">
                  {variants.map((variant, index) => {
                    const error = variantErrors[index];
                    const archived = Boolean(variant.isArchived);
                    const badge = stockBadgeTone(variant.stockOnHand);
                    return (
                      <li
                        key={variant.key}
                        className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:gap-6 md:first:pt-3"
                      >
                        <div className="flex items-center justify-between gap-3 md:contents">
                          <div className="flex min-w-0 flex-wrap items-center gap-2 md:order-1 md:flex-1">
                            <span
                              className={cn("type-label", archived ? "text-ink-muted" : "text-ink")}
                            >
                              {variant.label}
                            </span>
                            {archived && <Badge tone="neutral">Archived</Badge>}
                          </div>
                          <div className="md:order-3 md:w-28">
                            {archived ? (
                              <span className="type-caption text-ink-muted tabular-nums">
                                {formatCount(variant.stockOnHand)} on hand
                              </span>
                            ) : (
                              <Badge tone={badge.tone}>{badge.label}</Badge>
                            )}
                          </div>
                        </div>
                        <div className="flex w-full flex-col gap-1 md:order-2 md:w-auto md:items-end">
                          <label
                            htmlFor={`product-variant-price-${index}`}
                            className="type-caption text-ink-muted md:sr-only"
                          >
                            Price (USD)
                          </label>
                          <div className="relative flex w-full items-center md:w-32">
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute left-3 type-body-sm text-ink-muted"
                            >
                              $
                            </span>
                            <Input
                              id={`product-variant-price-${index}`}
                              inputMode="decimal"
                              placeholder="0.00"
                              autoComplete="off"
                              value={variant.price}
                              disabled={archived}
                              aria-label={`Price for ${variant.label} (USD)`}
                              aria-invalid={!!error}
                              onChange={(event) => onChangeVariantPrice(index, event.target.value)}
                              className="pl-6 text-right tabular-nums"
                            />
                          </div>
                          {error && <FieldError errors={[{ message: error }]} />}
                        </div>
                        {isEditing && onToggleVariantArchived && (
                          <div className="flex justify-end md:order-4 md:w-24">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={archived && isProductArchived}
                              title={
                                archived && isProductArchived
                                  ? "Unarchive the product first."
                                  : undefined
                              }
                              aria-label={
                                archived ? `Unarchive ${variant.label}` : `Archive ${variant.label}`
                              }
                              onClick={() => onToggleVariantArchived(index)}
                            >
                              {archived ? "Unarchive" : "Archive"}
                            </Button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {isEditing && extraArchivedVariants.length > 0 && (
        <Card>
          <CardHeader className="flex flex-col gap-1">
            <CardTitle>Archived variants</CardTitle>
            <p className="type-body-sm text-pretty text-ink-muted">
              Variants from removed option values stay in past orders and stock history. Add their
              values back above and save to bring them back.
            </p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-line">
              {extraArchivedVariants.map((variant) => {
                const label =
                  variant.optionValues.length > 0
                    ? variant.optionValues.map((sel) => sel.value).join(" / ")
                    : "Default";
                return (
                  <li
                    key={variant.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-ink-muted"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="type-label text-ink-muted">{label}</span>
                      <Badge tone="neutral">Archived</Badge>
                    </div>
                    <span className="type-body-sm text-ink-muted tabular-nums">
                      {formatUsd(variant.price)} · {formatCount(variant.stockOnHand)} on hand
                    </span>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      )}
    </>
  );
}
