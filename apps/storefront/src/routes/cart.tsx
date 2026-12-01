import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/cart/.
export const Route = createFileRoute("/cart")({
  component: () => <PlaceholderPage title="Cart" />,
});
