import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Thin route: the screen itself goes in src/features/pos/.
// The POS is light only, even when the admin is dark: `light` makes this a light island.
export const Route = createFileRoute("/_app/pos")({
  component: () => (
    <div className="light -m-8 min-h-full bg-surface p-8 text-ink">
      <PlaceholderPage title="POS" />
    </div>
  ),
});
