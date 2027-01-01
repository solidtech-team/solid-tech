import { createFileRoute } from "@tanstack/react-router";
import { DeliveryMethodsPage } from "@/features/settings/delivery-methods-page";

export const Route = createFileRoute("/_app/delivery-methods")({
  component: DeliveryMethodsPage,
});
