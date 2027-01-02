import { createFileRoute } from "@tanstack/react-router";
import { OrderPage } from "@/features/orders/order-page";
import { parsePositiveIntId } from "@/lib/route-params";

// Thin route: the screen itself lives in src/features/orders/.
export const Route = createFileRoute("/_app/orders/$orderId")({
  component: OrderRoute,
});

function OrderRoute() {
  const { orderId } = Route.useParams();
  return <OrderPage orderId={parsePositiveIntId(orderId)} />;
}
