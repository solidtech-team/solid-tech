import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the page itself goes in src/features/catalog/.
export const Route = createFileRoute("/p/$productSlug")({
  component: Page,
});

function Page() {
  const { productSlug } = Route.useParams();
  return <PlaceholderPage title={`Product: ${productSlug}`} />;
}
