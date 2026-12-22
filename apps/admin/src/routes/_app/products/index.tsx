import type { ListStaffProductsSort } from "@solid-tech/api-client";
import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { ProductsPage } from "@/features/catalog/products-page";

const sortValues: [ListStaffProductsSort, ...ListStaffProductsSort[]] = [
  "name,asc",
  "name,desc",
  "createdAt,desc",
  "createdAt,asc",
];

const productsSearchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(0).optional().catch(undefined),
  size: z.coerce.number().int().min(1).max(100).optional().catch(undefined),
  sort: z.enum(sortValues).optional().catch(undefined),
  status: z.enum(["archived"]).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/products/")({
  validateSearch: productsSearchSchema,
  component: ProductsIndexRoute,
});

function ProductsIndexRoute() {
  const { q = "", page = 0, size = 20, sort = "name,asc", status } = Route.useSearch();
  return <ProductsPage q={q} page={page} size={size} sort={sort} status={status ?? "active"} />;
}
