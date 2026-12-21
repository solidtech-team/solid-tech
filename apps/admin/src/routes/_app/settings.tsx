import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";
import { SettingsHeader } from "@/components/settings-header";

// Thin route: store settings arrive with SET-2 (#90). The shared header gives admins a direct
// tab to /staff right from Settings.
export const Route = createFileRoute("/_app/settings")({
  component: () => (
    <div className="flex flex-col gap-4">
      <SettingsHeader subtitle="Store rules and staff accounts." />
      <PlaceholderPage title="Store rules" note="Store settings arrive with SET-2." />
    </div>
  ),
});
