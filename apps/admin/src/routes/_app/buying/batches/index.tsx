import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { BatchesPage } from "@/features/receiving/batches-page";

const batchesSearchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(["collecting", "sent", "receiving", "costed"]).optional().catch(undefined),
  forwarderId: z.coerce.number().int().min(1).optional().catch(undefined),
  page: z.coerce.number().int().min(0).default(0).catch(0),
  size: z.coerce.number().int().min(1).max(100).default(20).catch(20),
});

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/batches/")({
  validateSearch: batchesSearchSchema,
  component: BatchesRoute,
});

function BatchesRoute() {
  const { q, status, forwarderId, page, size } = Route.useSearch();
  return <BatchesPage q={q} status={status} forwarderId={forwarderId} page={page} size={size} />;
}
