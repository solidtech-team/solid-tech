import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/catalog/.
export const Route = createFileRoute("/bundles/$slug")({
  component: Page,
});

function Page() {
  const { slug } = Route.useParams();
  return <PlaceholderPage title={`Bundle: ${slug}`} />;
}
