import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/receiving/.
export const Route = createFileRoute("/_app/receipts")({
  component: () => <PlaceholderPage title="Stock receipts" />,
});
