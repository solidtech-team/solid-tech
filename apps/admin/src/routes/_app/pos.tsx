import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/pos/.
export const Route = createFileRoute("/_app/pos")({
  component: () => <PlaceholderPage title="POS" />,
});
