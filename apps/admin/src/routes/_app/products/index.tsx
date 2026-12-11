import { createFileRoute } from "@tanstack/react-router";
import { ProductsHeader } from "@/features/catalog/products-header";

// Thin route: the Products list screen arrives in CAT-2 (#42).
export const Route = createFileRoute("/_app/products/")({
  component: ProductsIndexRoute,
});

function ProductsIndexRoute() {
  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <ProductsHeader subtitle="Products list arrives in CAT-2." />
    </div>
  );
}
