import { ApiError, getGetPublicProductQueryOptions } from "@solid-tech/api-client";
import { createFileRoute } from "@tanstack/react-router";
import { selectVariantQuantity, useCartStore } from "@/features/cart/cart-store";
import { ProductPage } from "@/features/catalog/product-page";

// Thin route: prefetches on the server for SSR/SEO, wires cart store into ProductPage without
// features/catalog importing features/cart (apps/storefront/AGENTS.md).
export const Route = createFileRoute("/p/$productSlug")({
  loader: async ({ context, params }) => {
    try {
      const product = await context.queryClient.ensureQueryData(
        getGetPublicProductQueryOptions(params.productSlug),
      );
      return { product };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { product: null };
      }
      return { product: null };
    }
  },
  head: ({ loaderData }) => {
    const product = loaderData?.product;
    if (!product) {
      return {
        meta: [{ title: "Product · Solid Tech" }],
      };
    }
    const description = product.description
      ? product.description.replace(/\s+/g, " ").slice(0, 160)
      : `${product.name} in ${product.category.name} at Solid Tech.`;
    return {
      meta: [
        { title: `${product.name} · Solid Tech` },
        { name: "description", content: description },
      ],
    };
  },
  component: Page,
});

function Page() {
  const { productSlug } = Route.useParams();
  const items = useCartStore((state) => state.items);
  const addItem = useCartStore((state) => state.addItem);

  return (
    <ProductPage
      slug={productSlug}
      onAddToCart={addItem}
      getCartQuantity={(variantId) => selectVariantQuantity(items, variantId)}
    />
  );
}
