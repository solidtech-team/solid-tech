import type { ProductPage, ProductSummary } from "@solid-tech/api-client";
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
  staleTime = 0,
  fetchMock,
}: {
  role?: "admin" | "employee";
  initialEntry?: string;
  staleTime?: number;
  fetchMock: (url: string, init?: RequestInit) => Response | Promise<Response>;
}) {
  const spy = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const requestInit = init ?? (input instanceof Request ? { method: input.method } : undefined);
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
    return Promise.resolve(fetchMock(url, requestInit));
  });
  vi.stubGlobal("fetch", spy);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime } },
  });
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
    queryClient,
    unmount: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const mouse: ProductSummary = {
  id: 7,
  categoryId: 1,
  categoryName: "Mice",
  name: "Smallwolf Mouse",
  slug: "smallwolf-mouse",
  warrantyDays: 180,
  flatDeliveryFee: null,
  isActive: true,
  variantCount: 1,
  defaultPrice: "1029.00",
  pricesDiffer: false,
  totalStockOnHand: 1234,
};

describe("ProductsPage list", () => {
  test.each(["admin", "employee"] as const)(
    "puts number columns last and opens products only for admins (%s)",
    async (role) => {
      const { container, unmount } = await renderProductsRoute({
        role,
        fetchMock: (url) =>
          url.endsWith("/categories")
            ? jsonResponse([])
            : jsonResponse({ items: [mouse], page: 0, size: 20, totalItems: 1, totalPages: 1 }),
      });
      await act(() => vi.waitFor(() => expect(container.textContent).toContain("Smallwolf Mouse")));

      expect([...container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual([
        "Product",
        "Category",
        "Warranty",
        "Delivery fee",
        "On hand",
        "Price",
      ]);
      expect(
        [...container.querySelectorAll("tbody td")].slice(-2).map((td) => td.textContent),
      ).toEqual(["1,234", "$1,029.00"]);
      expect(container.querySelectorAll('a[href="/products/7/edit"]').length > 0).toBe(
        role === "admin",
      );
      await unmount();
    },
  );

  test("keeps the old rows, dimmed, while the next page loads", async () => {
    let release = () => {};
    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      fetchMock: (url) => {
        if (url.endsWith("/categories")) return jsonResponse([]);
        const page = new URL(url, "http://localhost").searchParams.get("page") === "1" ? 1 : 0;
        const answer = jsonResponse({
          items: [{ ...mouse, id: 7 + page, name: page ? "Kemove K87" : "Smallwolf Mouse" }],
          page,
          size: 1,
          totalItems: 2,
          totalPages: 2,
        });
        if (page === 0) return answer;
        return new Promise((resolve) => (release = () => resolve(answer)));
      },
    });
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("1–1 of 2 products")));

    const next = [...container.querySelectorAll("button")].find((b) => b.textContent === "Next");
    await act(async () => next?.click());
    await act(() =>
      vi.waitFor(() => expect(container.querySelector('[aria-busy="true"]')).not.toBeNull()),
    );
    expect(container.textContent).toContain("Smallwolf Mouse");

    await act(async () => release());
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("2–2 of 2 products")));
    expect(container.textContent).toContain("Kemove K87");
    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    // The tab stays selected with ?page= in the URL.
    const tabs = '[aria-label="Products pages"] [aria-current="page"]';
    expect(container.querySelector(tabs)?.textContent).toContain("Products");
    await unmount();
  });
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

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("1 product")));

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
        // 5 or fewer left is marked, and the number stands beside the mark.
        expect(container.querySelector("tbody")?.textContent).toMatch(/Low stock4/);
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

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("On hand 9")));

    await unmount();
  });

  test.each([
    { list: "products", initialEntry: "/products", count: "1 product" },
    { list: "search results", initialEntry: "/products?q=mouse", count: "1 variant" },
  ])("a failed refresh keeps the $list and says so", async ({ initialEntry, count }) => {
    let online = true;
    const { container, queryClient, unmount } = await renderProductsRoute({
      initialEntry,
      fetchMock: (url) => {
        if (!online) throw new TypeError("Failed to fetch");
        const item = url.includes("/variants/search")
          ? { variantId: 42, productId: 7, productName: "Smallwolf Mouse", price: "29.00" }
          : {
              id: 7,
              name: "Smallwolf Mouse",
              isActive: true,
              defaultPrice: "29.00",
              totalStockOnHand: 9,
            };
        return jsonResponse({ items: [item], page: 0, size: 20, totalItems: 1, totalPages: 1 });
      },
    });
    await act(() => vi.waitFor(() => expect(container.textContent).toContain(count)));

    online = false;
    await act(() => queryClient.refetchQueries());

    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("What you see may be out of date.")),
    );
    expect(container.textContent).toContain("Smallwolf Mouse");
    expect(container.textContent).toContain(count);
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

    // The button goes away with the empty list, so the title takes the focus.
    const clear = [...container.querySelectorAll<HTMLButtonElement>("main button")].find(
      (button) => button.textContent === "Clear search",
    );
    await act(async () => clear?.click());
    await act(() => vi.waitFor(() => expect(document.activeElement?.tagName).toBe("H1")));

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
                isActive: true,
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

  test("shows From only when a product's variants cost different amounts", async () => {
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
          pricesDiffer: true,
          totalStockOnHand: 10,
        },
        {
          id: 3,
          categoryId: 11,
          categoryName: "Keyboards",
          name: "Aula F75",
          slug: "aula-f75",
          warrantyDays: 180,
          flatDeliveryFee: null,
          isActive: true,
          variantCount: 2,
          defaultPrice: "45.00",
          pricesDiffer: false,
          totalStockOnHand: 0,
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
          pricesDiffer: false,
          totalStockOnHand: 4,
        },
      ],
      page: 0,
      size: 20,
      totalItems: 3,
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
    expect(container.textContent).toContain("$45.00");
    expect(container.textContent).not.toContain("From $45.00");

    // One badge a row, and only when the stock is low or out.
    const badges = [...container.querySelectorAll("tbody tr")].map(
      (row) => row.querySelector("[data-slot=badge]")?.textContent,
    );
    expect(badges).toEqual([undefined, "Out of stock", "Low stock"]);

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

  test("refetches updated price in search results after saving a product edit with 30s staleTime", async () => {
    let currentPrice = "29.00";

    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products?q=smallwolf",
      staleTime: 30_000,
      fetchMock: (url, init) => {
        const method = init?.method?.toUpperCase() ?? "GET";
        if (url.includes("/api/v1/staff/admin/variants/search")) {
          return jsonResponse({
            items: [
              {
                variantId: 42,
                productId: 7,
                productName: "Smallwolf Mouse",
                variantLabel: null,
                price: currentPrice,
                avgCost: "17.26",
                availableStock: 6,
                isActive: true,
              },
            ],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        if (url.endsWith("/api/v1/staff/products/7") && method === "GET") {
          return jsonResponse({
            id: 7,
            categoryId: 1,
            categoryName: "Mice",
            name: "Smallwolf Mouse",
            slug: "smallwolf-mouse",
            description: null,
            warrantyDays: 180,
            flatDeliveryFee: null,
            isActive: true,
            options: [
              {
                id: 1,
                name: "Color",
                position: 0,
                values: [{ id: 101, value: "Black", position: 0 }],
              },
            ],
            variants: [
              {
                id: 42,
                price: currentPrice,
                stockOnHand: 6,
                isActive: true,
                optionValues: [
                  { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
                ],
                photoIds: [],
              },
            ],
            archivedVariants: [],
            photos: [],
            thumbnailPhotoId: null,
          });
        }
        if (url.endsWith("/api/v1/staff/products/7") && method === "PATCH") {
          currentPrice = "34.00";
          return jsonResponse({
            id: 7,
            categoryId: 1,
            categoryName: "Mice",
            name: "Smallwolf Mouse",
            slug: "smallwolf-mouse",
            description: null,
            warrantyDays: 180,
            flatDeliveryFee: null,
            isActive: true,
            options: [
              {
                id: 1,
                name: "Color",
                position: 0,
                values: [{ id: 101, value: "Black", position: 0 }],
              },
            ],
            variants: [
              {
                id: 42,
                price: currentPrice,
                stockOnHand: 6,
                isActive: true,
                optionValues: [
                  { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
                ],
                photoIds: [],
              },
            ],
            archivedVariants: [],
            photos: [],
            thumbnailPhotoId: null,
          });
        }
        if (url.endsWith("/api/v1/staff/products/7/links")) {
          return jsonResponse({ items: [] });
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return jsonResponse([
            {
              id: 1,
              parentId: null,
              name: "Mice",
              slug: "mice",
              isActive: true,
              activeProductCount: 1,
            },
          ]);
        }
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
              variantCount: 1,
              defaultPrice: currentPrice,
              totalStockOnHand: 6,
            },
          ],
          page: 0,
          size: 20,
          totalItems: 1,
          totalPages: 1,
        });
      },
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("$29.00")));

    const editLink = container.querySelector('a[href="/products/7/edit"]') as HTMLAnchorElement;
    expect(editLink).not.toBeNull();
    await act(async () => {
      editLink.click();
    });

    await act(() =>
      vi.waitFor(() => {
        const priceInput = container.querySelector(
          "#product-variant-price-0",
        ) as HTMLInputElement | null;
        expect(priceInput?.value).toBe("29.00");
      }),
    );

    const priceInput = container.querySelector("#product-variant-price-0") as HTMLInputElement;
    await act(async () => {
      setInputValue(priceInput, "34.00");
    });

    const saveButton = Array.from(container.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("Save changes"),
    ) as HTMLButtonElement;
    expect(saveButton).not.toBeNull();
    await act(async () => {
      saveButton.click();
    });

    await act(() =>
      vi.waitFor(() => {
        const searchInput = container.querySelector(
          'input[aria-label="Search products and variants"]',
        );
        expect(searchInput).not.toBeNull();
      }),
    );

    const searchInput = container.querySelector(
      'input[aria-label="Search products and variants"]',
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(searchInput, "smallwolf");
      searchInput.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("$34.00")));
    expect(container.textContent).not.toContain("$29.00");

    await unmount();
  });

  test("shows an Archived badge instead of a stock badge for archived admin search results", async () => {
    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products?q=mouse",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/admin/variants/search")) {
          return jsonResponse({
            items: [
              {
                variantId: 99,
                productId: 12,
                productName: "Legacy Mouse",
                variantLabel: "Silver",
                price: "20.00",
                avgCost: "11.50",
                availableStock: 3,
                isActive: false,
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
        expect(container.textContent).toContain("Legacy Mouse");
        expect(container.textContent).toContain("Archived");
        expect(container.querySelector("tbody")?.textContent).toMatch(/Archived3/);
      }),
    );

    expect(container.textContent).not.toContain("In stock");
    expect(container.textContent).not.toContain("Low stock");
    expect(container.textContent).not.toContain("Out of stock");
    expect(container.querySelector('a[href="/products/12/edit"]')).not.toBeNull();

    await unmount();
  });
});

describe("ProductsPage active and archived filter", () => {
  const archivedMouse: ProductSummary = {
    ...mouse,
    id: 15,
    name: "Old Wired Mouse",
    slug: "old-wired-mouse",
    isActive: false,
    totalStockOnHand: 0,
    defaultPrice: "12.00",
  };

  test("lets admins switch between Active and Archived without inline Unarchive or Delete buttons, and hides chips while searching", async () => {
    const { container, fetchSpy, unmount } = await renderProductsRoute({
      role: "admin",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/admin/variants/search")) {
          return jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 });
        }
        if (url.includes("/api/v1/staff/products")) {
          const parsed = new URL(url, "http://localhost");
          const status = parsed.searchParams.get("status");
          return jsonResponse({
            items: status === "archived" ? [archivedMouse] : [mouse],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        return jsonResponse([]);
      },
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("Smallwolf Mouse")));

    const chipGroup = container.querySelector('[aria-label="Show"]');
    expect(chipGroup).not.toBeNull();
    const chipButtons = [...(chipGroup?.querySelectorAll("button") ?? [])];
    expect(chipButtons.map((b) => b.textContent?.trim())).toEqual(["Active", "Archived"]);
    expect(chipButtons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(chipButtons[1]?.getAttribute("aria-pressed")).toBe("false");

    // Click Archived chip -> loads status=archived without inline Unarchive or Delete buttons.
    await act(async () => {
      chipButtons[1]?.click();
    });
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("Old Wired Mouse")));

    const productCalls = fetchSpy.mock.calls
      .map((call) => (call[0] instanceof Request ? call[0].url : String(call[0])))
      .filter((url) => url.includes("/api/v1/staff/products"));
    expect(productCalls.some((url) => url.includes("status=archived"))).toBe(true);
    expect(container.querySelector('a[href="/products/15/edit"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Unarchive");
    expect(container.textContent).not.toContain("Delete");

    // Searching hides the Active/Archived chips; clearing brings them back.
    const searchInput = container.querySelector(
      'input[aria-label="Search products and variants"]',
    ) as HTMLInputElement;
    await act(async () => {
      setInputValue(searchInput, "mouse");
      searchInput.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await act(() =>
      vi.waitFor(() => expect(container.querySelector('[aria-label="Show"]')).toBeNull()),
    );

    await act(async () => {
      searchInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(() =>
      vi.waitFor(() => expect(container.querySelector('[aria-label="Show"]')).not.toBeNull()),
    );

    await unmount();
  });

  test("shows 'No archived products' empty state without a New product button", async () => {
    const { container, unmount } = await renderProductsRoute({
      role: "admin",
      initialEntry: "/products?status=archived",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/products")) {
          return jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 });
        }
        return jsonResponse([]);
      },
    });

    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("No archived products")),
    );
    expect(container.textContent).not.toContain("No products yet");
    // The archived empty state inside the card has no New product CTA.
    expect(container.querySelector('[data-slot="card"] a[href="/products/new"]')).toBeNull();

    await unmount();
  });

  test("hides Active/Archived chips from employees and ignores ?status=archived for employees", async () => {
    const { container, fetchSpy, unmount } = await renderProductsRoute({
      role: "employee",
      initialEntry: "/products?status=archived",
      fetchMock: (url) => {
        if (url.includes("/api/v1/staff/products")) {
          return jsonResponse({
            items: [mouse],
            page: 0,
            size: 20,
            totalItems: 1,
            totalPages: 1,
          });
        }
        return jsonResponse([]);
      },
    });

    await act(() => vi.waitFor(() => expect(container.textContent).toContain("Smallwolf Mouse")));
    expect(container.querySelector('[aria-label="Show"]')).toBeNull();

    const productCalls = fetchSpy.mock.calls
      .map((call) => (call[0] instanceof Request ? call[0].url : String(call[0])))
      .filter((url) => url.includes("/api/v1/staff/products"));
    expect(productCalls.every((url) => !url.includes("status=archived"))).toBe(true);

    await unmount();
  });
});
