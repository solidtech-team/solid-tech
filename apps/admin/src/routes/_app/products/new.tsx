import { createFileRoute } from "@tanstack/react-router";
import { CreateProductPage } from "@/features/catalog/product-form";

export const Route = createFileRoute("/_app/products/new")({
  component: CreateProductPage,
});
