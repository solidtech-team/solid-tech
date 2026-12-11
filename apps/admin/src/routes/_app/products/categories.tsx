import { createFileRoute } from "@tanstack/react-router";
import * as z from "zod";
import { CategoriesPage } from "@/features/catalog/categories-page";

const categoriesSearchSchema = z.object({
  tab: z.enum(["active", "archived"]).catch("active"),
});

export const Route = createFileRoute("/_app/products/categories")({
  validateSearch: categoriesSearchSchema,
  component: CategoriesRoute,
});

function CategoriesRoute() {
  const { tab } = Route.useSearch();
  return <CategoriesPage tab={tab} />;
}
