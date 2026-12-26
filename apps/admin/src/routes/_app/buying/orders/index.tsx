import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { ChinaOrdersPage } from "@/features/receiving/china-orders-page";

const chinaOrdersSearchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(["ordered", "arrived", "cancelled"]).optional().catch(undefined),
  platform: z.enum(["pinduoduo", "taobao", "alibaba_1688"]).optional().catch(undefined),
  page: z.coerce.number().int().min(0).default(0).catch(0),
  size: z.coerce.number().int().min(1).max(100).default(20).catch(20),
});

// Thin route: the screen itself lives in src/features/receiving/.
export const Route = createFileRoute("/_app/buying/orders/")({
  validateSearch: chinaOrdersSearchSchema,
  component: ChinaOrdersRoute,
});

function ChinaOrdersRoute() {
  const { q, status, platform, page, size } = Route.useSearch();
  return <ChinaOrdersPage q={q} status={status} platform={platform} page={page} size={size} />;
}
