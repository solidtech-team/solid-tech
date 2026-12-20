import type { ProductPage } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  Reflect.set(HTMLInputElement.prototype, "value", value, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function renderProductsRoute({
  role = "employee",
  initialEntry = "/products",
  fetchMock,
}: {
  role?: "admin" | "employee";
  initialEntry?: string;
  fetchMock: (url: string) => Response;
}) {
  const spy = vi.fn((input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith("/api/v1/staff/session")) {
      return Promise.resolve(
        jsonResponse({
          id: 1,
          fullName: "Test Staff",
          username: "staff",
          role,
          mustChangePassword: false,
        }),
      );
    }
    return Promise.resolve(fetchMock(url));
  });
  vi.stubGlobal("fetch", spy);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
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

  return {
    container,
    fetchSpy: spy,
    unmount: () => act(async () => root.unmount()),
  };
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

    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products?page=9",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/products")) {
          return jsonResponse(emptyTailPage);
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return jsonResponse([]);
        }
        return jsonResponse({ code: "NOT_FOUND" }, 404);
      },
    });

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toContain("Nothing on this page");
      }),
    );
    expect(container.textContent).not.toContain("No products yet");
    expect(container.textContent).toContain("Go to first page");

    await unmount();
  });
});

describe("ProductsPage variant search", () => {
  test("searches active variants by name and variant label and restores products on clear", async () => {
    const { container, fetchSpy, unmount } = await renderProductsRoute({
      role: "employee",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/variants/search")) {
          return jsonResponse({
            items: [
              {
                variantId: 42,
                productId: 7,
                productName: "Smallwolf Mouse",
                variantLabel: "Black, Pro",
                price: "29.00",
                availableStock: 4,
              },
            ],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        if (url.includes("/api/v1/staff/products")) {
          return jsonResponse({
            items: [
              {
                id: 7,
                categoryId: 1,
                categoryName: "Mice",
                name: "Smallwolf Mouse",
                slug: "smallwolf-mouse",
                warrantyDays: 180,
                flatDeliveryFee: null,
                isActive: true,
                variantCount: 2,
                defaultPrice: "29.00",
                totalStockOnHand: 9,
              },
            ],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        return jsonResponse([]);
      },
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("Showing 1 of 1")));

    const searchInput = container.querySelector(
      'input[aria-label="Search products and variants"]',
    ) as HTMLInputElement;
    expect(searchInput).not.toBeNull();

    await act(async () => {
      setInputValue(searchInput, "smallwolf black");
      searchInput.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toContain("Smallwolf Mouse");
        expect(container.textContent).toContain("Black, Pro");
        expect(container.textContent).toContain("$29.00");
        expect(container.textContent).toContain("4 available");
      }),
    );

    const searchCalls = fetchSpy.mock.calls
      .map((call) => (call[0] instanceof Request ? call[0].url : String(call[0])))
      .filter((url) => url.includes("/api/v1/staff/variants/search"));
    expect(searchCalls.length).toBeGreaterThan(0);
    expect(searchCalls[0]).toContain("q=smallwolf+black");
    expect(container.textContent).not.toContain("Avg. cost");

    const adminSearchCalls = fetchSpy.mock.calls
      .map((call) => (call[0] instanceof Request ? call[0].url : String(call[0])))
      .filter((url) => url.includes("/api/v1/staff/admin/variants/search"));
    expect(adminSearchCalls).toHaveLength(0);

    const clearButton = container.querySelector(
      'button[aria-label="Clear search"]',
    ) as HTMLButtonElement;
    expect(clearButton).not.toBeNull();

    await act(async () => {
      clearButton.click();
    });

    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("/p/smallwolf-mouse")),
    );

    await unmount();
  });

  test("shows an empty state when no active variants match the query", async () => {
    const { container, unmount } = await renderProductsRoute({
      role: "employee",
      initialEntry: "/products?q=nonexistent",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/variants/search")) {
          return jsonResponse({
            items: [],
            page: 0,
            size: 20,
            totalItems: 0,
            totalPages: 0,
          });
        }
        return jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 });
      },
    });

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toContain("No matching variants");
        expect(container.textContent).toContain("Clear search");
      }),
    );

    await unmount();
  });

  test("shows average cost with a lock header only for admins", async () => {
    const { container, fetchSpy, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products?q=smallwolf+black",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/admin/variants/search")) {
          return jsonResponse({
            items: [
              {
                variantId: 42,
                productId: 7,
                productName: "Smallwolf Mouse",
                variantLabel: "Black, Pro",
                price: "29.00",
                avgCost: "17.26",
                availableStock: 6,
              },
            ],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        return jsonResponse([]);
      },
    });

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toContain("Avg. cost");
        expect(container.textContent).toContain("$17.26");
        expect(container.textContent).toContain("Smallwolf Mouse");
      }),
    );

    const calledUrls = fetchSpy.mock.calls.map((call) =>
      call[0] instanceof Request ? call[0].url : String(call[0]),
    );
    expect(calledUrls.some((url) => url.includes("/api/v1/staff/admin/variants/search"))).toBe(
      true,
    );
    expect(calledUrls.some((url) => url.includes("/api/v1/staff/variants/search"))).toBe(false);

    await unmount();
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

    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/products")) {
          return jsonResponse(pageWithVariants);
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return jsonResponse([]);
        }
        return jsonResponse({ code: "NOT_FOUND" }, 404);
      },
    });

    await act(() =>
      vi.waitFor(() => {
        expect(container.textContent).toContain("Ugreen USB-C Cable");
      }),
    );
    expect(container.textContent).toContain("4 variants");
    expect(container.textContent).toContain("From $3.00");
    expect(container.textContent).toContain("$19.00");
    expect(container.textContent).not.toContain("From $19.00");
    expect(container.textContent).not.toContain("1 variants");

    await unmount();
  });

  test("keeps a trailing space while debouncing and clears on Escape", async () => {
    const { container, fetchSpy, unmount } = await renderProductsRoute({
      role: "employee",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/variants/search")) {
          return jsonResponse({
            items: [
              {
                variantId: 42,
                productId: 7,
                productName: "Smallwolf Mouse",
                variantLabel: "Black",
                price: "29.00",
                availableStock: 4,
              },
            ],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        return jsonResponse({
          items: [],
          page: 0,
          size: 20,
          totalItems: 0,
          totalPages: 0,
        });
      },
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("No products yet")));

    const searchInput = container.querySelector(
      'input[aria-label="Search products and variants"]',
    ) as HTMLInputElement;

    await act(async () => {
      setInputValue(searchInput, "smallwolf ");
    });

    await act(() =>
      vi.waitFor(() => {
        const urls = fetchSpy.mock.calls.map((call) =>
          call[0] instanceof Request ? call[0].url : String(call[0]),
        );
        expect(
          urls.some(
            (url) => url.includes("/api/v1/staff/variants/search") && url.includes("q=smallwolf"),
          ),
        ).toBe(true);
      }),
    );

    expect(searchInput.value).toBe("smallwolf ");

    await act(async () => {
      setInputValue(searchInput, `${searchInput.value}black`);
    });

    await act(() =>
      vi.waitFor(() => {
        const urls = fetchSpy.mock.calls.map((call) =>
          call[0] instanceof Request ? call[0].url : String(call[0]),
        );
        expect(
          urls.some(
            (url) =>
              url.includes("/api/v1/staff/variants/search") && url.includes("q=smallwolf+black"),
          ),
        ).toBe(true);
      }),
    );

    await act(async () => {
      searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(searchInput.value).toBe("");
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("No products yet")));

    await unmount();
  });
});
