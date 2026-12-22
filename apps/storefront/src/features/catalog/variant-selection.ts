import type { PublicProductVariant } from "@solid-tech/api-client";

export type SelectedOptionValues = Record<number, number>;

/** Pre-selects the first available variant, falling back to the first variant when all are sold out. */
export function pickInitialVariant(variants: PublicProductVariant[]): PublicProductVariant | null {
  return variants.find((variant) => variant.availableStock > 0) ?? variants[0] ?? null;
}

export function selectionFromVariant(variant: PublicProductVariant | null): SelectedOptionValues {
  if (!variant) return {};
  const selected: SelectedOptionValues = {};
  for (const ov of variant.optionValues) {
    selected[ov.optionId] = ov.optionValueId;
  }
  return selected;
}

export function findMatchingVariant(
  variants: PublicProductVariant[],
  selected: SelectedOptionValues,
): PublicProductVariant | null {
  return (
    variants.find(
      (variant) =>
        variant.optionValues.length > 0 &&
        variant.optionValues.every((ov) => selected[ov.optionId] === ov.optionValueId),
    ) ?? null
  );
}

/**
 * Resolves the variant when a customer picks `optionValueId` for `optionId`.
 * Matches the full current selection first; if that combination is unavailable (e.g. archived),
 * falls back to an active variant with the picked value (preferring in-stock first).
 */
export function resolveVariantForPick(
  variants: PublicProductVariant[],
  current: SelectedOptionValues,
  optionId: number,
  optionValueId: number,
): PublicProductVariant | null {
  const next: SelectedOptionValues = { ...current, [optionId]: optionValueId };
  const exact = findMatchingVariant(variants, next);
  if (exact) return exact;

  const candidates = variants.filter((variant) =>
    variant.optionValues.some(
      (ov) => ov.optionId === optionId && ov.optionValueId === optionValueId,
    ),
  );
  return candidates.find((variant) => variant.availableStock > 0) ?? candidates[0] ?? null;
}

/** True when picking `optionValueId` with the other current selections resolves to 0 available stock. */
export function isOptionValueOutOfStock(
  variants: PublicProductVariant[],
  current: SelectedOptionValues,
  optionId: number,
  optionValueId: number,
): boolean {
  const resolved = resolveVariantForPick(variants, current, optionId, optionValueId);
  return !resolved || resolved.availableStock <= 0;
}

/** Joins option values with ", " in option position order, or null for a single default variant. */
export function formatVariantLabel(variant: PublicProductVariant | null): string | null {
  if (!variant || variant.optionValues.length === 0) return null;
  return variant.optionValues.map((ov) => ov.value).join(", ");
}
