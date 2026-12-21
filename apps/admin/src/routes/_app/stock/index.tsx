import { StockFilter } from "@solid-tech/api-client/zod";
import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { StockPage } from "@/features/inventory/stock-page";

const stockSearchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  show: StockFilter.optional().catch(undefined),
  page: z.coerce.number().int().min(0).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/stock/")({
  validateSearch: stockSearchSchema,
  component: StockIndexRoute,
});

function StockIndexRoute() {
  const { q = "", show = "all", page = 0 } = Route.useSearch();
  return <StockPage q={q} show={show} page={page} />;
}
