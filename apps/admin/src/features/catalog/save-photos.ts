import {
  addProductPhoto,
  getStaffProduct,
  problemOf,
  removeProductPhoto,
  setProductThumbnail,
  setProductVariantPhotos,
  type VariantPhotoLinksInput,
} from "@solid-tech/api-client";
import type { FormPhoto } from "@/features/catalog/use-product-photos";
import {
  buildVariantPhotoPayload,
  type PhotoLinkOption,
  type PhotoTarget,
} from "@/features/catalog/variant-photo-links";

/**
 * The photo-to-variant link intent from the Photos card, ready to resolve against the saved
 * product's variants once any newly added photos finish uploading.
 */
export interface PendingVariantPhotoLinks {
  orderedPhotos: Array<{ key: string; savedId?: number }>;
  targetsByKey: Record<string, PhotoTarget | undefined>;
  followOption?: string;
  /** The form's option combinations, so variants outside the form keep their existing links. */
  formOptions: PhotoLinkOption[];
  /** Set once the other photos' links are sent: a retry only adds these photos. */
  keysToAdd?: string[];
}

export interface SavedVariantForPhotos {
  id: number;
  optionValues: Array<{ optionName: string; value: string }>;
}

/**
 * What the admin changed in the Photos card. `thumbnail` is set when they picked another, or when
 * it is a new photo. `variantLinks` is set when photo-to-variant assignments or order must be saved.
 */
export interface PhotoChanges {
  removedIds: number[];
  added: FormPhoto[];
  thumbnail?: FormPhoto;
  variantLinks?: PendingVariantPhotoLinks;
}

/** The changes that didn't go through, ready to be sent again, and why the last one failed. */
export interface UnsavedPhotos {
  changes: PhotoChanges;
  error: unknown;
}

export function hasPhotoChanges({
  removedIds,
  added,
  thumbnail,
  variantLinks,
}: PhotoChanges): boolean {
  return (
    removedIds.length > 0 ||
    added.length > 0 ||
    thumbnail !== undefined ||
    variantLinks !== undefined
  );
}

/**
 * Sends the changes in an order the API can follow: a new photo has no id until it's uploaded.
 * One that fails doesn't stop the others. Returns what is left, or undefined when all is saved.
 */
export async function savePhotos(
  productId: number,
  changes: PhotoChanges,
  savedVariants: SavedVariantForPhotos[],
): Promise<UnsavedPhotos | undefined> {
  const left: PhotoChanges = {
    removedIds: [],
    added: [],
    thumbnail: changes.thumbnail,
    variantLinks: changes.variantLinks
      ? {
          ...changes.variantLinks,
          orderedPhotos: changes.variantLinks.orderedPhotos.map((item) => ({ ...item })),
        }
      : undefined,
  };
  let lastError: unknown;

  // First, so they make room for the new ones.
  for (const photoId of changes.removedIds) {
    try {
      await removeProductPhoto(productId, photoId);
    } catch (error) {
      // Not there any more, for example removed by another admin: nothing left to do.
      if (problemOf(error)?.code === "NOT_FOUND") continue;
      left.removedIds.push(photoId);
      lastError = error;
    }
  }

  // One by one: the API lists photos in the order they arrive.
  const savedIds = new Set<number>();
  const uploadedIdByKey = new Map<string, number>();
  for (const photo of changes.added) {
    if (!photo.picked) continue;
    const { files } = photo.picked;
    try {
      const arrivedId = photo.mayBeSaved
        ? await findSavedPhoto(productId, files.small, savedIds)
        : undefined;
      const id = arrivedId ?? (await addProductPhoto(productId, files)).id;
      savedIds.add(id);
      uploadedIdByKey.set(photo.key, id);
      if (photo.key === left.thumbnail?.key) left.thumbnail = { ...photo, savedId: id };
    } catch (error) {
      // Without a problem from the API, the photo may be saved and only the answer got lost.
      left.added.push(problemOf(error) ? photo : { ...photo, mayBeSaved: true });
      lastError = error;
    }
  }

  if (left.variantLinks && uploadedIdByKey.size > 0) {
    left.variantLinks.orderedPhotos = left.variantLinks.orderedPhotos.map((entry) => {
      const uploadedId = uploadedIdByKey.get(entry.key);
      return uploadedId !== undefined ? { ...entry, savedId: uploadedId } : entry;
    });
  }

  // Without an id the picked thumbnail didn't upload, so both wait for the next try.
  if (left.thumbnail?.savedId !== undefined) {
    try {
      await setProductThumbnail(productId, { photoId: left.thumbnail.savedId });
      left.thumbnail = undefined;
    } catch (error) {
      lastError = error;
    }
  }

  // Send links right away for photos that already have an id; if any linked upload failed, keep
  // `variantLinks` so "Try again" completes the remaining links once that upload succeeds.
  if (left.variantLinks) {
    const missingUpload = left.variantLinks.orderedPhotos.some((entry) => {
      if (entry.savedId !== undefined) return false;
      const target = left.variantLinks?.targetsByKey[entry.key];
      return target === "all" || (Array.isArray(target) && target.length > 0);
    });
    const keysWithoutId = left.variantLinks.orderedPhotos
      .filter((entry) => entry.savedId === undefined)
      .map((entry) => entry.key);
    const hasAnySavedPhoto = left.variantLinks.orderedPhotos.some(
      (entry) => entry.savedId !== undefined,
    );
    if (hasAnySavedPhoto || !missingUpload) {
      const sendVariantLinks = async () => {
        const variants = buildVariantPhotoPayload(
          left.variantLinks!.orderedPhotos,
          left.variantLinks!.targetsByKey,
          left.variantLinks!.followOption,
          savedVariants,
          left.variantLinks!.formOptions,
        );
        await setProductVariantPhotos(productId, {
          variants: left.variantLinks!.keysToAdd
            ? await addToCurrentLinks(productId, variants, left.variantLinks!)
            : variants,
        });
        if (missingUpload) left.variantLinks!.keysToAdd = keysWithoutId;
        else left.variantLinks = undefined;
      };
      try {
        await sendVariantLinks();
      } catch (error) {
        // Another admin may have removed one of the saved photos since this form opened: drop
        // missing photos from the retry payload and try once more.
        if (problemOf(error)?.code === "NOT_FOUND") {
          try {
            const current = await getStaffProduct(productId);
            const livePhotoIds = new Set(current.photos.map((photo) => photo.id));
            const pruned = left.variantLinks.orderedPhotos.filter(
              (entry) => entry.savedId === undefined || livePhotoIds.has(entry.savedId),
            );
            if (pruned.length < left.variantLinks.orderedPhotos.length) {
              left.variantLinks.orderedPhotos = pruned;
              await sendVariantLinks();
            } else {
              lastError = error;
            }
          } catch (retryError) {
            lastError = retryError;
          }
        } else {
          lastError = error;
        }
      }
    } else {
      left.variantLinks.keysToAdd = keysWithoutId;
    }
  }

  return hasPhotoChanges(left) ? { changes: left, error: lastError } : undefined;
}

/**
 * The product's photo that is this very file, if it has one. The API stores files as they are
 * sent, so the same photo has the same bytes. `exceptIds` are photos already matched to another.
 */
async function findSavedPhoto(
  productId: number,
  small: Blob,
  exceptIds: Set<number>,
): Promise<number | undefined> {
  const { photos } = await getStaffProduct(productId);
  for (const { id, smallUrl } of photos) {
    if (exceptIds.has(id)) continue;
    const response = await fetch(smallUrl);
    if (response.ok && (await isSameFile(await response.blob(), small))) return id;
  }
  return undefined;
}

async function isSameFile(one: Blob, other: Blob): Promise<boolean> {
  if (one.size !== other.size) return false;
  const otherBytes = new Uint8Array(await other.arrayBuffer());
  return new Uint8Array(await one.arrayBuffer()).every((byte, index) => byte === otherBytes[index]);
}

/**
 * Adds the photos that were still missing to the variants' links as they are now, in the place
 * they were given.
 */
async function addToCurrentLinks(
  productId: number,
  picked: VariantPhotoLinksInput[],
  { orderedPhotos, keysToAdd }: PendingVariantPhotoLinks,
): Promise<VariantPhotoLinksInput[]> {
  const product = await getStaffProduct(productId);
  const current = new Map(
    [...product.variants, ...product.archivedVariants].map(({ id, photoIds }) => [id, photoIds]),
  );
  const order = orderedPhotos.map((photo) => photo.savedId);
  const idsToAdd = new Set(
    orderedPhotos.filter((photo) => keysToAdd?.includes(photo.key)).map((photo) => photo.savedId),
  );
  return picked.map(({ variantId, photoIds }) => {
    const result = [...(current.get(variantId) ?? [])];
    photoIds.forEach((photoId) => {
      if (!idsToAdd.has(photoId) || result.includes(photoId)) return;
      const after = new Set(order.slice(order.indexOf(photoId) + 1));
      const place = result.findIndex((id) => after.has(id));
      result.splice(place === -1 ? result.length : place, 0, photoId);
    });
    return { variantId, photoIds: result };
  });
}
