import { createFileRoute } from "@tanstack/react-router";
import { CnyTopupsPage } from "@/features/receiving/cny-topups-page";

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/top-ups")({
  component: CnyTopupsPage,
});
