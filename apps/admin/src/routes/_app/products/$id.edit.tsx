import { createFileRoute } from "@tanstack/react-router";
import { EditProductPage } from "@/features/catalog/product-form";

export const Route = createFileRoute("/_app/products/$id/edit")({
  component: EditProductRoute,
});

function EditProductRoute() {
  const { id } = Route.useParams();
  return <EditProductPage productId={Number(id)} />;
}
