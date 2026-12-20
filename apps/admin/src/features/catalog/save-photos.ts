import { addProductPhoto, removeProductPhoto, setProductThumbnail } from "@solid-tech/api-client";
import type { FormPhoto } from "@/features/catalog/use-product-photos";

/** What the admin changed in the Photos card. `thumbnail` is set only when they picked another. */
export interface PhotoChanges {
  removedIds: number[];
  added: FormPhoto[];
  thumbnail?: FormPhoto;
}

/** Sends the changes in an order the API can follow: a new photo has no id until it's uploaded. */
export async function savePhotos(productId: number, changes: PhotoChanges): Promise<void> {
  // First, so they make room for the new ones.
  for (const photoId of changes.removedIds) await removeProductPhoto(productId, photoId);

  const uploadedIds = new Map<string, number>();
  // One by one: the API lists photos in the order they arrive.
  for (const { key, picked } of changes.added) {
    if (!picked) continue;
    const uploaded = await addProductPhoto(productId, picked.files);
    uploadedIds.set(key, uploaded.id);
  }

  if (!changes.thumbnail) return;
  const photoId = changes.thumbnail.savedId ?? uploadedIds.get(changes.thumbnail.key);
  if (photoId !== undefined) await setProductThumbnail(productId, { photoId });
}
