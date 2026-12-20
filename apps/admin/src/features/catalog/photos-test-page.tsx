// TEMPORARY (issue 44): tries the Photos card on a real product until PR 140 is merged and the card
// moves into the product form. Never merge this page.
import { useGetStaffProduct, type ProductDetail } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import { useProductPhotos } from "@/features/catalog/use-product-photos";

export function PhotosTestPage({ productId }: { productId: number }) {
  const product = useGetStaffProduct(productId);
  if (!product.data) return <p className="type-body">Loading…</p>;
  return <PhotosTest product={product.data} />;
}

function PhotosTest({ product }: { product: ProductDetail }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const photos = useProductPhotos(product.photos, product.thumbnailPhotoId);
  const productId = product.id;

  const leave = () => void navigate({ to: "/products" });
  const save = () => {
    void savePhotosInBackground({
      productId,
      changes: photos.changes,
      queryClient,
      openProduct: () => void navigate({ to: "/products/photos-test", search: { id: productId } }),
    });
    leave();
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <h1 className="type-headline">Photos of {product.name}</h1>
      <ProductPhotosCard photos={photos} />
      <div className="flex justify-end gap-3">
        <Button variant="secondary" onClick={leave}>
          Cancel
        </Button>
        {/* A photo still being cropped isn't in the changes yet. */}
        <Button onClick={save} disabled={photos.preparingCount > 0}>
          Save changes
        </Button>
      </div>
    </div>
  );
}
