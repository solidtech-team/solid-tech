import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/catalog/.
export const Route = createFileRoute("/c/$categorySlug")({
  component: Page,
});

function Page() {
  const { categorySlug } = Route.useParams();
  return <PlaceholderPage title={`Category: ${categorySlug}`} />;
}
