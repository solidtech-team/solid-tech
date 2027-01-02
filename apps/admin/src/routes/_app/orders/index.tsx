import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/orders/.
export const Route = createFileRoute("/_app/orders/")({
  component: () => <PlaceholderPage title="Orders" />,
});
