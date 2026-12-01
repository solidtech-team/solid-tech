import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/returns/.
export const Route = createFileRoute("/_app/returns")({
  component: () => <PlaceholderPage title="Returns" />,
});
