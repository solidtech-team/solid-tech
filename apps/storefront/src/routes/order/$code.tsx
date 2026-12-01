import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/checkout/.
// The order code is guessable today; the link gets an unguessable token in V2 (#15).
export const Route = createFileRoute("/order/$code")({
  component: Page,
});

function Page() {
  const { code } = Route.useParams();
  return <PlaceholderPage title={`Order: ${code}`} />;
}
