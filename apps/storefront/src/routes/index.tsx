import { createFileRoute } from "@tanstack/react-router";
import { ApiStatus } from "@/components/api-status";
import { PlaceholderPage } from "@/components/placeholder-page";

export const Route = createFileRoute("/")({
  component: () => <Home />,
});

function Home() {
  return (
    <PlaceholderPage title="Solid Tech" note="Skeleton only: no UI design yet.">
      <ApiStatus />
    </PlaceholderPage>
  );
}
