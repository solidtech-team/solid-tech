import { createFileRoute } from "@tanstack/react-router";
import { BatchDetailPage } from "@/features/receiving/batch-detail-page";
import { parsePositiveIntId } from "@/features/receiving/china-order-labels";

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/batches/$batchId")({
  component: BatchDetailRoute,
});

function BatchDetailRoute() {
  const { batchId } = Route.useParams();
  return <BatchDetailPage batchId={parsePositiveIntId(batchId)} />;
}
