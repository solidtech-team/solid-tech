import { createFileRoute, redirect } from "@tanstack/react-router";

// Thin route: /buying opens the CNY top-ups tab until China orders / batches land.
export const Route = createFileRoute("/_app/buying/")({
  beforeLoad: () => {
    throw redirect({ to: "/buying/top-ups" });
  },
});
