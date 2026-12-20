import type { ProductPage } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const adminSession = { id: 1, fullName: "Chanthy Admin", username: "chanthy", role: "admin" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function waitFor<T>(check: () => T | null | undefined, timeoutMs = 2000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = check();
    if (value != null && value !== false) return value;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
  throw new Error("Timed out waiting for condition");
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ProductsPage empty & pagination states", () => {
  test("page past the end shows 'Nothing on this page' with a link to the first page", async () => {
    const emptyTailPage: ProductPage = {
      items: [],
      page: 9,
      size: 20,
      totalItems: 3,
      totalPages: 1,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.includes("/api/v1/staff/products")) {
          return Promise.resolve(jsonResponse(emptyTailPage));
        }
        if (url.endsWith("/api/v1/staff/categories")) return Promise.resolve(jsonResponse([]));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products?page=9"] }),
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

    await waitFor(() => container.textContent?.includes("Nothing on this page"));
    expect(container.textContent).not.toContain("No products yet");
    expect(container.textContent).toContain("Go to first page");

    await act(async () => {
      root.unmount();
    });
  });

  test("shows 'From $...' and variant count for multi-variant products while keeping single-variant prices plain", async () => {
    const pageWithVariants: ProductPage = {
      items: [
        {
          id: 1,
          categoryId: 10,
          categoryName: "Cables",
          name: "Ugreen USB-C Cable",
          slug: "ugreen-usb-c-cable",
          warrantyDays: 30,
          flatDeliveryFee: null,
          isActive: true,
          variantCount: 4,
          defaultPrice: "3.00",
          totalStockOnHand: 10,
        },
        {
          id: 2,
          categoryId: 11,
          categoryName: "Mice",
          name: "Smallwolf Mouse",
          slug: "smallwolf-mouse",
          warrantyDays: 180,
          flatDeliveryFee: "2.00",
          isActive: true,
          variantCount: 1,
          defaultPrice: "19.00",
          totalStockOnHand: 4,
        },
      ],
      page: 0,
      size: 20,
      totalItems: 2,
      totalPages: 1,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.includes("/api/v1/staff/products")) {
          return Promise.resolve(jsonResponse(pageWithVariants));
        }
        if (url.endsWith("/api/v1/staff/categories")) return Promise.resolve(jsonResponse([]));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products"] }),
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

    await waitFor(() => container.textContent?.includes("Ugreen USB-C Cable"));
    expect(container.textContent).toContain("4 variants");
    expect(container.textContent).toContain("From $3.00");
    expect(container.textContent).toContain("$19.00");
    expect(container.textContent).not.toContain("From $19.00");
    expect(container.textContent).not.toContain("1 variants");

    await act(async () => {
      root.unmount();
    });
  });
});
