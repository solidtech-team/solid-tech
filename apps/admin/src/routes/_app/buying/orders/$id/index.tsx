import { createFileRoute } from "@tanstack/react-router";
import { ChinaOrderDetailPage } from "@/features/receiving/china-order-detail-page";
import { parsePositiveIntId } from "@/features/receiving/china-order-labels";

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/orders/$id/")({
  component: ChinaOrderDetailRoute,
});

function ChinaOrderDetailRoute() {
  const { id } = Route.useParams();
  return <ChinaOrderDetailPage orderId={parsePositiveIntId(id)} />;
}
