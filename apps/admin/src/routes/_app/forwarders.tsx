import { createFileRoute } from "@tanstack/react-router";
import { ForwardersPage } from "@/features/receiving/forwarders-page";

export const Route = createFileRoute("/_app/forwarders")({
  component: ForwardersPage,
});
