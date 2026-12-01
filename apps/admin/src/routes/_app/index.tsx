import { createFileRoute } from "@tanstack/react-router";
import { ApiStatus } from "@/components/api-status";
import { PlaceholderPage } from "@/components/placeholder-page";

export const Route = createFileRoute("/_app/")({
  component: () => (
    <PlaceholderPage title="Solid Tech Admin" note="Skeleton only: no UI design yet.">
      <ApiStatus />
    </PlaceholderPage>
  ),
});
