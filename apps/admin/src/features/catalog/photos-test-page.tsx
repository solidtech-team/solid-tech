// TEMPORARY (issue 44): tries the Photos card on a real product until PR 140 is merged and the card
// moves into the product form. Never merge this page.
import {
  getGetStaffProductQueryKey,
  useGetStaffProduct,
  type ProductDetail,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { uploadPhotos } from "@/features/catalog/photo-upload";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import { useProductPhotos } from "@/features/catalog/use-product-photos";

export function PhotosTestPage({ productId }: { productId: number }) {
  const product = useGetStaffProduct(productId);
  const [saves, setSaves] = useState(0);
  if (!product.data) return <p className="type-body">Loading…</p>;
  return (
    <PhotosTest key={saves} product={product.data} onSaved={() => setSaves((count) => count + 1)} />
  );
}

function PhotosTest({ product, onSaved }: { product: ProductDetail; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const photos = useProductPhotos(product.photos);

  const save = async () => {
    await uploadPhotos(product.id, photos.newPhotos);
    await queryClient.invalidateQueries({ queryKey: getGetStaffProductQueryKey(product.id) });
    onSaved();
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="type-headline">Photos of {product.name}</h1>
      <ProductPhotosCard photos={photos} />
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={onSaved}>
          Cancel
        </Button>
        <Button onClick={() => void save()}>Save changes</Button>
      </div>
    </div>
  );
}
