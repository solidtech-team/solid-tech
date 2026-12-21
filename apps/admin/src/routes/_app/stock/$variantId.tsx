import { createFileRoute } from "@tanstack/react-router";
import { VariantStockPage } from "@/features/inventory/variant-stock-page";

export const Route = createFileRoute("/_app/stock/$variantId")({
  component: VariantStockRoute,
});

function VariantStockRoute() {
  const { variantId } = Route.useParams();
  return <VariantStockPage variantId={Number(variantId)} />;
}
