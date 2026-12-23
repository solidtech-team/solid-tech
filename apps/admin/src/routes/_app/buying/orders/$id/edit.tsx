import { createFileRoute } from "@tanstack/react-router";
import { ChinaOrderEditPage } from "@/features/receiving/china-order-form-page";
import { parsePositiveIntId } from "@/features/receiving/china-order-labels";

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/orders/$id/edit")({
  component: ChinaOrderEditRoute,
});

function ChinaOrderEditRoute() {
  const { id } = Route.useParams();
  return <ChinaOrderEditPage orderId={parsePositiveIntId(id)} />;
}
