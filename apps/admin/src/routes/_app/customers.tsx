import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/customers/.
export const Route = createFileRoute("/_app/customers")({
  component: () => <PlaceholderPage title="Customers" />,
});
