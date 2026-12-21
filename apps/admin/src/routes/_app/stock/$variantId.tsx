import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { VariantStockPage } from "@/features/inventory/variant-stock-page";

const variantStockSearchSchema = z.object({
  page: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/stock/$variantId")({
  validateSearch: variantStockSearchSchema,
  component: VariantStockRoute,
});

function VariantStockRoute() {
  const { variantId } = Route.useParams();
  const { page = 0 } = Route.useSearch();
  return <VariantStockPage variantId={Number(variantId)} page={page} />;
}
