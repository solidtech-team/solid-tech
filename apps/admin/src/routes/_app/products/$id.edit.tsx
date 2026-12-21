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
    <div className="flex flex-col gap-4">
      <EditProductPage productId={productId} />
      <ProductLinksPanel
        // Its own panel per product, like the form: "Open product" in a toast can go from one
        // product straight to another while Add link is open.
        key={productId}
        productId={productId}
      />
    </div>
  );
}
