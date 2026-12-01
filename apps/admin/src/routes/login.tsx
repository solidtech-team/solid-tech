import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";

// Public: the only page staff can open without a session.
export const Route = createFileRoute("/login")({
  component: () => (
    <PlaceholderPage title="Log in" note="Staff login arrives with the login story." />
  ),
});
