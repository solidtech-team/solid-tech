import { createFileRoute } from "@tanstack/react-router";
import { EditProductPage } from "@/features/catalog/product-form";
import { ProductLinksPanel } from "@/features/receiving/product-links-panel";

export const Route = createFileRoute("/_app/products/$id/edit")({
  component: EditProductRoute,
});

function EditProductRoute() {
  const { id } = Route.useParams();
  const productId = Number(id);
  return (
    <EditProductPage
      // A page per product, with its own save: a save of the product left behind must not take
      // the admin off this one ("Open product" in a toast goes from one product to another).
      key={productId}
      productId={productId}
      whereWeBuy={
        <ProductLinksPanel
          // Its own panel per product too, so an open Add link doesn't follow the admin.
          key={productId}
          productId={productId}
        />
      }
    />
  );
}
