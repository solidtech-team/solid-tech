import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { ManualChangesPage } from "@/features/inventory/manual-changes-page";

const manualChangesSearchSchema = z.object({
  page: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/stock/manual-changes")({
  validateSearch: manualChangesSearchSchema,
  component: ManualChangesRoute,
});

function ManualChangesRoute() {
  const { page = 0 } = Route.useSearch();
  return <ManualChangesPage page={page} />;
}
