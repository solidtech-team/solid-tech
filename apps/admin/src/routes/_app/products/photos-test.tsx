import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { PhotosTestPage } from "@/features/catalog/photos-test-page";

// TEMPORARY (#44): deleted once the Photos card is in the product form.
export const Route = createFileRoute("/_app/products/photos-test")({
  validateSearch: z.object({ id: z.coerce.number().int().positive().catch(1) }),
  component: PhotosTestRoute,
});

function PhotosTestRoute() {
  const { id } = Route.useSearch();
  return <PhotosTestPage productId={id} />;
}
