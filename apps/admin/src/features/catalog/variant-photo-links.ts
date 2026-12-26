import type { VariantPhotoLinksInput } from "@solid-tech/api-client";

export interface PhotoLinkOption {
  id?: string;
  name: string;
  values: string[];
}

export interface VariantPhotoSnapshot {
  id: number;
  isActive: boolean;
  optionValues: Array<{ optionName: string; value: string }>;
  photoIds: number[];
}

/**
 * Which option values a photo shows for:
 * - `"all"` links the photo to every variant of the product.
 * - `string[]` links it to variants matching any of those values on the followed option (empty = unlinked).
 */
export type PhotoTarget = "all" | string[];

function keyOf(text: string): string {
  return text.trim().toLowerCase();
}

/** Filters options to those with a non-empty name and at least one non-empty value. */
export function readyLinkOptions(options: PhotoLinkOption[]): PhotoLinkOption[] {
  const result: PhotoLinkOption[] = [];
  const seenOptionNames = new Set<string>();
  for (const option of options) {
    const name = option.name.trim();
    if (!name) continue;
    const optKey = keyOf(name);
    if (seenOptionNames.has(optKey)) continue;
    const values: string[] = [];
    const seenValues = new Set<string>();
    for (const raw of option.values) {
      const val = raw.trim();
      if (!val) continue;
      const valKey = keyOf(val);
      if (seenValues.has(valKey)) continue;
      seenValues.add(valKey);
      values.push(val);
    }
    if (values.length === 0) continue;
    seenOptionNames.add(optKey);
    result.push({ ...(option.id ? { id: option.id } : {}), name, values });
  }
  return result;
}

function variantValueFor(
  variant: Pick<VariantPhotoSnapshot, "optionValues">,
  optionName: string,
): string | undefined {
  const target = keyOf(optionName);
  return variant.optionValues.find((sel) => keyOf(sel.optionName) === target)?.value;
}

function sourceVariantsOf(variants: VariantPhotoSnapshot[]): VariantPhotoSnapshot[] {
  const active = variants.filter((variant) => variant.isActive);
  return active.length > 0 ? active : variants;
}

/**
 * True when a variant's whole option combination belongs to the form: the exact same option set,
 * with every option value still listed in the form.
 */
export function isVariantInForm(
  variant: Pick<VariantPhotoSnapshot, "optionValues">,
  options: PhotoLinkOption[],
): boolean {
  const ready = readyLinkOptions(options);
  if (ready.length === 0 || variant.optionValues.length !== ready.length) return false;
  const valuesByOption = new Map(
    ready.map((opt) => [keyOf(opt.name), new Set(opt.values.map(keyOf))]),
  );
  const seenOptions = new Set<string>();
  for (const sel of variant.optionValues) {
    const optKey = keyOf(sel.optionName);
    const allowedValues = valuesByOption.get(optKey);
    if (!allowedValues || seenOptions.has(optKey)) return false;
    if (!allowedValues.has(keyOf(sel.value))) return false;
    seenOptions.add(optKey);
  }
  return seenOptions.size === ready.length;
}

/**
 * Looser match used when reading saved links and order: for every option present in both the form
 * and the variant, the variant's value must still be listed in the form. Options present on only
 * one side (such as a newly added or removed option) are ignored.
 */
function isVariantCompatibleForReading(
  variant: Pick<VariantPhotoSnapshot, "optionValues">,
  options: PhotoLinkOption[],
): boolean {
  const ready = readyLinkOptions(options);
  if (ready.length === 0 || variant.optionValues.length === 0) return false;
  const valuesByOption = new Map(
    ready.map((opt) => [keyOf(opt.name), new Set(opt.values.map(keyOf))]),
  );
  let shared = 0;
  for (const sel of variant.optionValues) {
    const allowedValues = valuesByOption.get(keyOf(sel.optionName));
    if (!allowedValues) continue;
    shared += 1;
    if (!allowedValues.has(keyOf(sel.value))) return false;
  }
  return shared > 0;
}

/**
 * Resolves the saved variants to read links and order from for `followOption`: variants compatible
 * with the form's current options and values, preferring active variants for each value of
 * `followOption` and falling back to archived variants for a value with no active variant (so
 * re-adding an archived colour brings back its saved photos and order).
 */
function effectiveInFormVariants(
  variants: VariantPhotoSnapshot[],
  options: PhotoLinkOption[],
  followOption: string | undefined,
): VariantPhotoSnapshot[] {
  const compatible = variants.filter((variant) => isVariantCompatibleForReading(variant, options));
  if (compatible.length === 0) return [];
  if (!followOption) return sourceVariantsOf(compatible);

  const byValue = new Map<string, VariantPhotoSnapshot[]>();
  for (const variant of compatible) {
    const val = variantValueFor(variant, followOption);
    if (val === undefined) continue;
    const valKey = keyOf(val);
    const list = byValue.get(valKey) ?? [];
    list.push(variant);
    byValue.set(valKey, list);
  }

  const effective: VariantPhotoSnapshot[] = [];
  for (const group of byValue.values()) {
    const active = group.filter((variant) => variant.isActive);
    effective.push(...(active.length > 0 ? active : group));
  }
  return effective;
}

function optionExplainsLinks(option: PhotoLinkOption, source: VariantPhotoSnapshot[]): boolean {
  const signatureByValue = new Map<string, string>();
  let matched = 0;
  for (const variant of source) {
    const value = variantValueFor(variant, option.name);
    if (value === undefined) continue;
    matched += 1;
    const valKey = keyOf(value);
    const sig = variant.photoIds.join(",");
    const prev = signatureByValue.get(valKey);
    if (prev === undefined) {
      signatureByValue.set(valKey, sig);
    } else if (prev !== sig) {
      return false;
    }
  }
  return matched > 0;
}

/**
 * Infers which option the product's variant photo links follow, so nothing extra needs to be stored
 * in the database (docs/design/admin-redesign.md "Photos for each colour"). Prefers options that
 * explain the saved links (every variant with the same value has identical `photoIds`), breaking
 * ties by dedicated-photo count, then Color/Colour, then the first option.
 */
export function inferFollowOption(
  options: PhotoLinkOption[],
  variants: VariantPhotoSnapshot[],
): string | undefined {
  const ready = readyLinkOptions(options);
  if (ready.length === 0) return undefined;
  if (ready.length === 1) return ready[0]!.name;

  const source = sourceVariantsOf(
    variants.filter((variant) => isVariantCompatibleForReading(variant, ready)),
  );
  const allPhotoIds = new Set<number>();
  for (const variant of source) {
    for (const photoId of variant.photoIds) allPhotoIds.add(photoId);
  }

  let candidates = ready;
  if (source.length > 0 && allPhotoIds.size > 0) {
    const explaining = ready.filter((option) => optionExplainsLinks(option, source));
    if (explaining.length === 1) return explaining[0]!.name;
    if (explaining.length > 1) candidates = explaining;

    let bestScore = 0;
    let bestCandidates: PhotoLinkOption[] = [];
    for (const option of candidates) {
      const valuesWithOwnPhoto = new Set<string>();
      for (const photoId of allPhotoIds) {
        const linkedValues = new Set<string>();
        for (const variant of source) {
          if (!variant.photoIds.includes(photoId)) continue;
          const value = variantValueFor(variant, option.name);
          if (value !== undefined) linkedValues.add(keyOf(value));
        }
        if (linkedValues.size === 1) {
          const [onlyValue] = linkedValues;
          if (onlyValue) valuesWithOwnPhoto.add(onlyValue);
        }
      }
      if (valuesWithOwnPhoto.size > bestScore) {
        bestScore = valuesWithOwnPhoto.size;
        bestCandidates = [option];
      } else if (valuesWithOwnPhoto.size === bestScore && bestScore > 0) {
        bestCandidates.push(option);
      }
    }
    if (bestCandidates.length > 0) candidates = bestCandidates;
  }

  const colorOption = candidates.find((opt) => {
    const k = keyOf(opt.name);
    return k === "color" || k === "colour";
  });
  return colorOption?.name ?? candidates[0]!.name;
}

/** Reads each saved photo's initial chip selection from the saved variant photo links. */
export function inferPhotoTargets(
  photoIds: number[],
  options: PhotoLinkOption[],
  variants: VariantPhotoSnapshot[],
  followOption: string | undefined,
): Record<number, PhotoTarget> {
  const ready = readyLinkOptions(options);
  const option = followOption
    ? ready.find((opt) => keyOf(opt.name) === keyOf(followOption))
    : undefined;
  const source =
    ready.length > 0
      ? effectiveInFormVariants(variants, ready, option?.name)
      : sourceVariantsOf(variants);

  const activeSource = sourceVariantsOf(source);
  const savedOptionValueKeys = new Set<string>();
  if (option) {
    for (const variant of activeSource) {
      const value = variantValueFor(variant, option.name);
      if (value !== undefined) savedOptionValueKeys.add(keyOf(value));
    }
  }

  const result: Record<number, PhotoTarget> = {};
  for (const photoId of photoIds) {
    if (source.length === 0) {
      result[photoId] = [];
      continue;
    }
    const linked = source.filter((variant) => variant.photoIds.includes(photoId));
    if (linked.length === 0) {
      result[photoId] = [];
      continue;
    }
    if (option) {
      const linkedKeys = new Set<string>();
      for (const variant of linked) {
        const value = variantValueFor(variant, option.name);
        if (value !== undefined) linkedKeys.add(keyOf(value));
      }
      const matchedValues = option.values.filter((value) => linkedKeys.has(keyOf(value)));
      if (
        (savedOptionValueKeys.size >= 2 &&
          activeSource.every((variant) => variant.photoIds.includes(photoId))) ||
        (linkedKeys.size >= 2 && linked.length === source.length)
      ) {
        result[photoId] = "all";
        continue;
      }
      if (option.values.length > 1) {
        result[photoId] = matchedValues;
        continue;
      }
    }
    if (linked.length === source.length) {
      result[photoId] = "all";
      continue;
    }
    result[photoId] = [];
  }
  return result;
}

/** Toggles one option value on a photo. Selecting every value collapses to `"all"`. */
export function togglePhotoValue(
  current: PhotoTarget,
  clickedValue: string,
  optionValues: string[],
): PhotoTarget {
  const clickedKey = keyOf(clickedValue);
  const canonical = optionValues.find((value) => keyOf(value) === clickedKey) ?? clickedValue;

  if (current === "all") {
    return [canonical];
  }

  const nextKeys = new Set(current.map(keyOf));
  if (nextKeys.has(clickedKey)) {
    nextKeys.delete(clickedKey);
  } else {
    nextKeys.add(clickedKey);
  }

  const ordered = optionValues.filter((value) => nextKeys.has(keyOf(value)));
  if (optionValues.length > 1 && ordered.length === optionValues.length) {
    return "all";
  }
  return ordered;
}

/** Keeps a photo's target in sync with the current values of the followed option. */
export function sanitizePhotoTarget(
  target: PhotoTarget | undefined,
  optionValues: string[],
): PhotoTarget {
  if (target === "all") return "all";
  if (!target || target.length === 0) return [];
  const selectedKeys = new Set(target.map(keyOf));
  const matched = optionValues.filter((value) => selectedKeys.has(keyOf(value)));
  if (optionValues.length > 1 && matched.length === optionValues.length) {
    return "all";
  }
  return matched;
}

function hasPath(edges: Map<number, Set<number>>, from: number, target: number): boolean {
  const stack = [from];
  const visited = new Set<number>([from]);
  while (stack.length > 0) {
    const current = stack.pop()!;
    for (const next of edges.get(current) ?? []) {
      if (next === target) return true;
      if (!visited.has(next)) {
        visited.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

/**
 * Orders a product's saved photos to match the positions saved in `variant_images`, breaking ties
 * by the oldest-first pool order. Unlinked photos keep their original order. When `options` are
 * provided, reads from the same compatible variants as the chips (`effectiveInFormVariants`), with
 * active variants winning over archived ones on disagreement.
 */
export function orderSavedPhotos<T extends { id: number }>(
  photos: T[],
  variants: VariantPhotoSnapshot[],
  options?: PhotoLinkOption[],
  followOption?: string,
): T[] {
  if (photos.length <= 1) return photos;
  const readyOptions = options ? readyLinkOptions(options) : [];
  const source =
    readyOptions.length > 0
      ? effectiveInFormVariants(variants, readyOptions, followOption)
      : sourceVariantsOf(variants);
  if (source.length === 0) return photos;

  const indexById = new Map<number, number>();
  const photoById = new Map<number, T>();
  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i]!;
    indexById.set(photo.id, i);
    photoById.set(photo.id, photo);
  }

  const minPos = new Map<number, number>();
  const activePhotos = new Set<number>();
  const edges = new Map<number, Set<number>>();
  const inDegree = new Map<number, number>();
  for (const photo of photos) {
    minPos.set(photo.id, Number.POSITIVE_INFINITY);
    edges.set(photo.id, new Set());
    inDegree.set(photo.id, 0);
  }

  // Active variants come first so their order and earliest position win when an archived variant
  // disagrees.
  const orderedSource = [
    ...source.filter((variant) => variant.isActive),
    ...source.filter((variant) => !variant.isActive),
  ];

  let hasAnyLinks = false;
  for (const variant of orderedSource) {
    const known = variant.photoIds.filter((id) => photoById.has(id));
    if (known.length === 0) continue;
    hasAnyLinks = true;
    for (let pos = 0; pos < known.length; pos++) {
      const id = known[pos]!;
      if (variant.isActive) {
        activePhotos.add(id);
        if (pos < (minPos.get(id) ?? Number.POSITIVE_INFINITY)) {
          minPos.set(id, pos);
        }
      } else if (!activePhotos.has(id) && pos < (minPos.get(id) ?? Number.POSITIVE_INFINITY)) {
        minPos.set(id, pos);
      }
      if (pos > 0) {
        const prev = known[pos - 1]!;
        if (
          prev !== id &&
          !edges.get(prev)!.has(id) &&
          (variant.isActive || !hasPath(edges, id, prev))
        ) {
          edges.get(prev)!.add(id);
          inDegree.set(id, (inDegree.get(id) ?? 0) + 1);
        }
      }
    }
  }
  if (!hasAnyLinks) return photos;

  const compareIds = (a: number, b: number) => {
    const posDiff =
      (minPos.get(a) ?? Number.POSITIVE_INFINITY) - (minPos.get(b) ?? Number.POSITIVE_INFINITY);
    if (posDiff !== 0) return posDiff;
    return (indexById.get(a) ?? 0) - (indexById.get(b) ?? 0);
  };

  const ready = photos
    .map((photo) => photo.id)
    .filter((id) => (inDegree.get(id) ?? 0) === 0)
    .sort(compareIds);
  const orderedIds: number[] = [];

  while (ready.length > 0) {
    const next = ready.shift()!;
    orderedIds.push(next);
    for (const neighbor of edges.get(next) ?? []) {
      const remaining = (inDegree.get(neighbor) ?? 1) - 1;
      inDegree.set(neighbor, remaining);
      if (remaining === 0) {
        ready.push(neighbor);
        ready.sort(compareIds);
      }
    }
  }

  if (orderedIds.length < photos.length) {
    const placed = new Set(orderedIds);
    const leftovers = photos
      .map((photo) => photo.id)
      .filter((id) => !placed.has(id))
      .sort(compareIds);
    orderedIds.push(...leftovers);
  }

  return orderedIds.map((id) => photoById.get(id)!);
}

/**
 * Returns option values that do not yet have a dedicated photo of their own (a kept photo linked
 * only to that value — matching the storefront's swatch rule). Returns empty when there are no
 * photos yet or the option has only one value.
 */
export function valuesWithoutOwnPhoto(
  optionValues: string[],
  keptPhotoKeys: string[],
  targetsByKey: Record<string, PhotoTarget | undefined>,
): string[] {
  if (keptPhotoKeys.length === 0 || optionValues.length <= 1) return [];
  const coveredKeys = new Set<string>();
  for (const photoKey of keptPhotoKeys) {
    const target = targetsByKey[photoKey];
    if (Array.isArray(target) && target.length === 1) {
      coveredKeys.add(keyOf(target[0]!));
    }
  }
  return optionValues.filter((value) => !coveredKeys.has(keyOf(value)));
}

/** Formats the calm note under the photo tiles naming values without a photo of their own. */
export function formatMissingPhotoNote(missingValues: string[]): string | undefined {
  if (missingValues.length === 0) return undefined;
  if (missingValues.length === 1) return `${missingValues[0]} has no photo yet.`;
  if (missingValues.length === 2) {
    return `${missingValues[0]} and ${missingValues[1]} have no photo yet.`;
  }
  return `${missingValues.slice(0, -1).join(", ")} and ${missingValues.at(-1)} have no photo yet.`;
}

/** Expands photo targets and photo order into per-variant ordered photo ids for the API. */
export function buildVariantPhotoPayload(
  orderedPhotos: Array<{ key: string; savedId?: number }>,
  targetsByKey: Record<string, PhotoTarget | undefined>,
  followOption: string | undefined,
  savedVariants: Array<{
    id: number;
    optionValues: Array<{ optionName: string; value: string }>;
  }>,
  formOptions: PhotoLinkOption[],
): VariantPhotoLinksInput[] {
  const resolvedPhotos = orderedPhotos
    .map((photo) => ({
      id: photo.savedId,
      target: targetsByKey[photo.key],
    }))
    .filter((entry): entry is { id: number; target: PhotoTarget | undefined } => entry.id != null);

  const readyFormOptions = readyLinkOptions(formOptions);
  const variantsInScope = savedVariants.filter((variant) =>
    isVariantInForm(variant, readyFormOptions),
  );

  return variantsInScope.map((variant) => {
    const value = followOption ? variantValueFor(variant, followOption) : undefined;
    const valueKey = value === undefined ? undefined : keyOf(value);
    const photoIds: number[] = [];

    for (const { id, target } of resolvedPhotos) {
      if (target === "all") {
        photoIds.push(id);
      } else if (
        Array.isArray(target) &&
        valueKey !== undefined &&
        target.some((picked) => keyOf(picked) === valueKey)
      ) {
        photoIds.push(id);
      }
    }

    return { variantId: variant.id, photoIds };
  });
}
