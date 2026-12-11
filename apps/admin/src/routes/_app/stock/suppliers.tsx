import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { SuppliersPage } from "@/features/receiving/suppliers-page";

const suppliersSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_app/stock/suppliers")({
  validateSearch: suppliersSearchSchema,
  component: SuppliersRoute,
});

function SuppliersRoute() {
  const { q } = Route.useSearch();
  return <SuppliersPage query={q ?? ""} />;
}
