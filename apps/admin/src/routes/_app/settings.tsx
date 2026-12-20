import { createFileRoute } from "@tanstack/react-router";
import { PlaceholderPage } from "@/components/placeholder-page";
import { SettingsHeader } from "@/components/settings-header";

// Thin route: store settings arrive with SET-2 (#90). The shared header gives admins a direct
// tab to /staff right from Settings.
export const Route = createFileRoute("/_app/settings")({
  component: () => (
    <div className="flex max-w-content-max flex-col gap-6">
      <SettingsHeader subtitle="Store rules and staff accounts." />
      <PlaceholderPage title="Store rules" note="Store settings arrive with SET-2." />
    </div>
  ),
});
