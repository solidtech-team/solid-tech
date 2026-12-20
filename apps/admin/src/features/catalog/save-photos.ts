import {
  addProductPhoto,
  problemOf,
  removeProductPhoto,
  setProductThumbnail,
} from "@solid-tech/api-client";
import type { FormPhoto } from "@/features/catalog/use-product-photos";

/** What the admin changed in the Photos card. `thumbnail` is set only when they picked another. */
export interface PhotoChanges {
  removedIds: number[];
  added: FormPhoto[];
  thumbnail?: FormPhoto;
}

/** The changes that didn't go through, ready to be sent again, and why the last one failed. */
export interface UnsavedPhotos {
  changes: PhotoChanges;
  error: unknown;
}

export function hasPhotoChanges({ removedIds, added, thumbnail }: PhotoChanges): boolean {
  return removedIds.length > 0 || added.length > 0 || thumbnail !== undefined;
}

/**
 * Sends the changes in an order the API can follow: a new photo has no id until it's uploaded.
 * One that fails doesn't stop the others. Returns what is left, or undefined when all is saved.
 */
export async function savePhotos(
  productId: number,
  changes: PhotoChanges,
): Promise<UnsavedPhotos | undefined> {
  const left: PhotoChanges = { removedIds: [], added: [], thumbnail: changes.thumbnail };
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
  for (const photo of changes.added) {
    if (!photo.picked) continue;
    try {
      const { id } = await addProductPhoto(productId, photo.picked.files);
      if (photo.key === left.thumbnail?.key) left.thumbnail = { ...photo, savedId: id };
    } catch (error) {
      left.added.push(photo);
      lastError = error;
    }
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

  return hasPhotoChanges(left) ? { changes: left, error: lastError } : undefined;
}
