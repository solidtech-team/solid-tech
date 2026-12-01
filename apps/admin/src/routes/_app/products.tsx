import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/catalog/.
export const Route = createFileRoute("/_app/products")({
  component: () => <PlaceholderPage title="Products" />,
});
