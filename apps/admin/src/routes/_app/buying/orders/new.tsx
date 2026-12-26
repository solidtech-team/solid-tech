import { createFileRoute } from "@tanstack/react-router";
import { ChinaOrderCreatePage } from "@/features/receiving/china-order-form-page";

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/orders/new")({
  component: ChinaOrderCreatePage,
});
