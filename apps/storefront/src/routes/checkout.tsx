import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/checkout/.
export const Route = createFileRoute("/checkout")({
  component: () => <PlaceholderPage title="Checkout" />,
});
