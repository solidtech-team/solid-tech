import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/settings/.
export const Route = createFileRoute("/_app/settings")({
  component: () => <PlaceholderPage title="Settings" />,
});
