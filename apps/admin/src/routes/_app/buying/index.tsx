import { createFileRoute, redirect } from "@tanstack/react-router";

// Thin route: /buying defaults to China orders (Buying: China orders, CNY top-ups).
export const Route = createFileRoute("/_app/buying/")({
  beforeLoad: () => {
    throw redirect({ to: "/buying/orders" });
  },
});
