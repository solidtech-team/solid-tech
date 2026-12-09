import { createFileRoute } from "@tanstack/react-router";
import { DesignSystemPage } from "@/features/design-system/design-system-page";

// Every shared component and token, to compare against DESIGN.md and the Design System.
export const Route = createFileRoute("/_app/design-system")({
  component: DesignSystemPage,
});
