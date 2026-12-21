import { createFileRoute } from "@tanstack/react-router";
import { SettingsHeader } from "@/components/settings-header";

// Thin route: store settings arrive with SET-2 (#90). The shared header gives admins a direct
// tab to /staff right from Settings.
export const Route = createFileRoute("/_app/settings")({
  component: () => (
    <div className="flex flex-col gap-4">
      <SettingsHeader />
      <p className="type-body-sm text-ink-muted">Store settings arrive with SET-2.</p>
    </div>
  ),
});
