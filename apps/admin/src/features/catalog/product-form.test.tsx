import type { Category, ProductDetail } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
  buildActiveCategoryOptions,
  buildEditCategoryOptions,
} from "@/features/catalog/product-form";
import { getAdminOnlySection } from "@/lib/staff-session";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const adminSession = { id: 1, fullName: "Chanthy Admin", username: "chanthy", role: "admin" };

const sampleCategories: Category[] = [
  { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 2 },
  {
    id: 2,
    parentId: 1,
    name: "Gaming mice",
    slug: "gaming-mice",
    isActive: true,
    activeProductCount: 1,
  },
  {
    id: 3,
    parentId: 1,
    name: "Archived sub",
    slug: "archived-sub",
    isActive: false,
    activeProductCount: 0,
  },
  {
    id: 4,
    parentId: null,
    name: "Legacy",
    slug: "legacy",
    isActive: false,
    activeProductCount: 0,
  },
];

const sampleProduct: ProductDetail = {
  id: 1,
  categoryId: 2,
  categoryName: "Gaming mice",
  name: "Smallwolf Mouse",
  slug: "smallwolf-mouse",
  description: "Wireless gaming mouse.",
  warrantyDays: 180,
  flatDeliveryFee: "2.00",
  isActive: true,
  variants: [{ id: 10, price: "25.00", stockOnHand: 4, isActive: true }],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("buildActiveCategoryOptions", () => {
  test("lists only active categories with sub-categories nested under their parent", () => {
    expect(buildActiveCategoryOptions(sampleCategories)).toEqual([
      { id: 1, label: "Mice" },
      { id: 2, label: "Mice › Gaming mice" },
    ]);
  });

  test("includes the product's current archived category in edit mode", () => {
    expect(buildEditCategoryOptions(sampleCategories, 4, "Legacy")).toEqual([
      { id: 4, label: "Legacy (archived)" },
      { id: 1, label: "Mice" },
      { id: 2, label: "Mice › Gaming mice" },
    ]);
    expect(buildEditCategoryOptions(sampleCategories, 3, "Archived sub")).toEqual([
      { id: 3, label: "Mice › Archived sub (archived)" },
      { id: 1, label: "Mice" },
      { id: 2, label: "Mice › Gaming mice" },
    ]);
  });
});

describe("product route admin guards", () => {
  test("blocks employees from adding or editing products while keeping list open", () => {
    expect(getAdminOnlySection("/products")).toBeNull();
    expect(getAdminOnlySection("/products/new")?.title).toBe("Adding products");
    expect(getAdminOnlySection("/products/42/edit")?.title).toBe("Editing products");
  });
});

describe("EditProductPage direct load / refresh", () => {
  test("waits for categories answering after the product and selects the product's category", async () => {
    let resolveCategories!: (value: Response) => void;
    const categoriesPromise = new Promise<Response>((resolve) => {
      resolveCategories = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/products/1")) {
          return Promise.resolve(jsonResponse(sampleProduct));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return categoriesPromise;
        }
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/1/edit"] }),
      context: { queryClient },
    });
    await router.load();

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
    });
    await flushUi();

    // While categories are still in flight, the loading card stays visible instead of showing a
    // half-loaded select defaulting to "Pick a category".
    expect(container.textContent).toContain("Loading product…");
    expect(container.querySelector("#product-category")).toBeNull();

    // Now categories answer after the product: the select renders with Gaming mice (id 2) selected.
    resolveCategories(jsonResponse(sampleCategories));
    await flushUi();

    const select = container.querySelector<HTMLSelectElement>("#product-category");
    expect(select).not.toBeNull();
    expect(select?.value).toBe("2");

    await act(async () => {
      root.unmount();
    });
  });
});
