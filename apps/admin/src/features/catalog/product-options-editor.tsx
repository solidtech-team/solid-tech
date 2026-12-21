import { MoneyRegExp } from "@solid-tech/api-client/zod";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import { Card, CardContent, CardHeader, CardTitle } from "@solid-tech/ui/components/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { AlertTriangleIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import type { KeyboardEvent } from "react";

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
}

/**
 * Generates every Cartesian combination for the given options in option order, carrying over
 * previously typed prices and existing variant metadata (id, read-only stock) when keys match,
 * and applying the store's inheritance rules for newly generated rows.
 */
export function buildVariantRows(
  options: OptionDraft[],
  previousRows: VariantRowDraft[],
  config: BuildVariantRowsOptions = {},
): VariantRowDraft[] {
  const { fallbackPrice = "", hydratedRows = [] } = config;
  const readyOptions = options
    .map((opt) => ({
      id: opt.keyId ?? opt.id,
      name: opt.name.trim(),
      saved: Boolean(opt.saved),
      values: opt.values.map((v) => v.trim()).filter((v) => v.length > 0),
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
      if (prev) {
        rows.push({
          key,
          label: optionValues.map((sel) => sel.value).join(" / "),
          optionValues,
          price: prev.price,
          stockOnHand: prev.stockOnHand,
          existingId: prev.existingId,
        });
        return;
      }
      const hydrated = hydratedByKey.get(key);
      if (hydrated) {
        rows.push({
          key,
          label: optionValues.map((sel) => sel.value).join(" / "),
          optionValues,
          price: hydrated.price,
          stockOnHand: hydrated.stockOnHand,
          existingId: hydrated.existingId,
        });
        return;
      }
      rows.push({
        key,
        label: optionValues.map((sel) => sel.value).join(" / "),
        optionValues,
        price: resolveNewPrice(optionValues, key),
        stockOnHand: 0,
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
  variantErrors: Record<number, string>;
  summaryErrors: { id: string; message: string }[];
}

export function validateOptionsAndVariants(
  options: OptionDraft[],
  variants: VariantRowDraft[],
): OptionsValidationResult {
  const optionErrors: Record<number, string> = {};
  const variantErrors: Record<number, string> = {};
  const summaryErrors: { id: string; message: string }[] = [];

  if (options.length === 0) {
    return { optionErrors, variantErrors, summaryErrors };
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
    }
  }

  const total = countCombinations(options);
  if (total > MAX_PRODUCT_VARIANTS) {
    summaryErrors.push({
      id: "product-options-card",
      message: `Keep a product to ${MAX_PRODUCT_VARIANTS} variants or fewer.`,
    });
    return { optionErrors, variantErrors, summaryErrors };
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

  return { optionErrors, variantErrors, summaryErrors };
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
  optionErrors,
  variantErrors,
  valueDrafts,
  valueDraftErrors,
  archivedWithStockCount,
  isEditing,
  onAddOption,
  onRenameOption,
  onRemoveOption,
  onChangeValueDraft,
  onCommitValueDraft,
  onRemoveValue,
  onChangeVariantPrice,
}: {
  options: OptionDraft[];
  variants: VariantRowDraft[];
  optionErrors: Record<number, string>;
  variantErrors: Record<number, string>;
  valueDrafts: Record<string, string>;
  valueDraftErrors: Record<string, string>;
  archivedWithStockCount: number;
  isEditing: boolean;
  onAddOption: () => void;
  onRenameOption: (index: number, name: string) => void;
  onRemoveOption: (index: number) => void;
  onChangeValueDraft: (optionId: string, value: string) => void;
  onCommitValueDraft: (optionIndex: number, optionId: string) => void;
  onRemoveValue: (optionIndex: number, valueIndex: number) => void;
  onChangeVariantPrice: (variantIndex: number, price: string) => void;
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
              Add options like Color or Length when variants have their own price or stock.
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

        {options.length > 0 && (
          <CardContent className="flex flex-col gap-5">
            {options.map((option, optionIndex) => {
              const draft = valueDrafts[option.id] ?? "";
              const draftError = valueDraftErrors[option.id];
              const optError = optionErrors[optionIndex];
              const placeholder = OPTION_PLACEHOLDERS[optionIndex] ?? "Option";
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
                        {optError && <FieldError errors={[{ message: optError }]} />}
                      </Field>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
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
                        {option.values.map((val, valueIndex) => (
                          <span
                            key={`${option.id}-${val}`}
                            className="inline-flex min-h-tap-target items-center gap-1 rounded-md border border-line bg-surface pl-3 pr-0 type-label text-ink"
                          >
                            <span>{val}</span>
                            <button
                              type="button"
                              onClick={() => onRemoveValue(optionIndex, valueIndex)}
                              aria-label={`Remove ${val} from ${option.name || `option ${optionIndex + 1}`}`}
                              className="inline-flex size-tap-target items-center justify-center rounded-md text-ink-muted transition-control hover:bg-surface-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            >
                              <XIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                            </button>
                          </span>
                        ))}
                      </div>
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
            {isEditing && archivedWithStockCount > 0 && (
              <Callout tone="warning">
                <AlertTriangleIcon strokeWidth={2} aria-hidden="true" />
                <CalloutTitle>
                  {archivedWithStockCount === 1
                    ? "1 existing variant with stock will be archived"
                    : `${archivedWithStockCount} existing variants with stock will be archived`}
                </CalloutTitle>
                <CalloutDescription>
                  Removed variants are archived, never deleted, so their stock and order history
                  stay intact.
                </CalloutDescription>
              </Callout>
            )}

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
                </div>
                <ul className="divide-y divide-line">
                  {variants.map((variant, index) => {
                    const error = variantErrors[index];
                    const badge = stockBadgeTone(variant.stockOnHand);
                    return (
                      <li
                        key={variant.key}
                        className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 md:flex-row md:items-center md:gap-6 md:first:pt-3"
                      >
                        <div className="flex items-center justify-between gap-3 md:contents">
                          <span className="type-label text-ink md:order-1 md:flex-1">
                            {variant.label}
                          </span>
                          <div className="md:order-3 md:w-28">
                            <Badge tone={badge.tone}>{badge.label}</Badge>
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
                              aria-label={`Price for ${variant.label} (USD)`}
                              aria-invalid={!!error}
                              onChange={(event) => onChangeVariantPrice(index, event.target.value)}
                              className="pl-6 text-right tabular-nums"
                            />
                          </div>
                          {error && <FieldError errors={[{ message: error }]} />}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </>
  );
}
