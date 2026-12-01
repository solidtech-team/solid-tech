import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/staff/.
export const Route = createFileRoute("/_app/staff")({
  component: () => <PlaceholderPage title="Staff" />,
});
