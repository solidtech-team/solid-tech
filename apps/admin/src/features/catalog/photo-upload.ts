import { addProductPhoto } from "@solid-tech/api-client";
import type { NewPhoto } from "@/features/catalog/use-product-photos";

/** Uploads new photos one by one: the API lists photos in the order they arrive. */
export async function uploadPhotos(productId: number, photos: NewPhoto[]): Promise<void> {
  for (const photo of photos) {
    await addProductPhoto(productId, photo.files);
  }
}
