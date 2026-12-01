import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/inventory/.
export const Route = createFileRoute("/_app/stock")({
  component: () => <PlaceholderPage title="Stock" />,
});
