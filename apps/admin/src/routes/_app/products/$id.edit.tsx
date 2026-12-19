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
    <div className="flex flex-col gap-6">
      <EditProductPage productId={productId} />
      <ProductLinksPanel productId={productId} />
    </div>
  );
}
