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
      productId={productId}
      whereWeBuy={
        <ProductLinksPanel
          // Its own panel per product, like the form: "Open product" in a toast can go from one
          // product straight to another while Add link is open.
          key={productId}
          productId={productId}
        />
      }
    />
  );
}
