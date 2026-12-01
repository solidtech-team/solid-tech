import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/reports/.
export const Route = createFileRoute("/_app/reports")({
  component: () => <PlaceholderPage title="Reports" />,
});
