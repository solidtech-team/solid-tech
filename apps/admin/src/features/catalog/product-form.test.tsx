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
import { buildVariantRows } from "@/features/catalog/product-options-editor";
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
  options: [],
  variants: [{ id: 10, price: "25.00", stockOnHand: 4, isActive: true, optionValues: [] }],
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

  test("shows the archived-category hint when editing a product in an archived category", async () => {
    const archivedCategoryProduct: ProductDetail = {
      ...sampleProduct,
      categoryId: 4,
      categoryName: "Legacy",
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/products/1")) {
          return Promise.resolve(jsonResponse(archivedCategoryProduct));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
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

    const select = container.querySelector<HTMLSelectElement>("#product-category");
    expect(select?.value).toBe("4");
    expect(container.textContent).toContain(
      "This category is archived. Pick an active one to move it.",
    );

    // Switching to an active category restores the regular hint.
    await act(async () => {
      if (select) {
        select.value = "1";
        select.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await flushUi();

    expect(container.textContent).toContain("Only active categories are shown.");
    expect(container.textContent).not.toContain(
      "This category is archived. Pick an active one to move it.",
    );

    await act(async () => {
      root.unmount();
    });
  });
});

describe("buildVariantRows", () => {
  test("builds 4 combinations for Color x Length and preserves existing prices when values change", () => {
    const first = buildVariantRows(
      [
        { id: "1", name: "Color", values: ["Black", "White"] },
        { id: "2", name: "Length", values: ["1m", "2m"] },
      ],
      [],
      "3.00",
    );

    expect(first.map((row) => row.label)).toEqual([
      "Black / 1m",
      "Black / 2m",
      "White / 1m",
      "White / 2m",
    ]);
    expect(first.every((row) => row.price === "3.00" && row.stockOnHand === 0)).toBe(true);

    const edited = first.map((row, idx) => (idx === 1 ? { ...row, price: "4.50" } : row));
    const expanded = buildVariantRows(
      [
        { id: "1", name: "Color", values: ["Black", "White", "Blue"] },
        { id: "2", name: "Length", values: ["1m", "2m"] },
      ],
      edited,
      "3.00",
    );

    expect(expanded).toHaveLength(6);
    expect(expanded.find((row) => row.label === "Black / 2m")?.price).toBe("4.50");
    expect(expanded.find((row) => row.label === "Blue / 1m")?.price).toBe("3.00");
  });
});

describe("CreateProductPage with options and variants", () => {
  test("adds Color x Length options, generates 4 variants with individual prices and no stock inputs, and submits them", async () => {
    let submittedBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
        }
        if (url.includes("/api/v1/staff/products") && init?.method === "POST") {
          submittedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(
            jsonResponse(
              {
                id: 99,
                categoryId: 1,
                categoryName: "Mice",
                name: "Ugreen USB-C Cable",
                slug: "ugreen-usb-c-cable",
                description: null,
                warrantyDays: 7,
                flatDeliveryFee: null,
                isActive: true,
                options: [],
                variants: [],
              },
              201,
            ),
          );
        }
        if (url.includes("/api/v1/staff/products")) {
          return Promise.resolve(
            jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
          );
        }
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/new"] }),
      context: { queryClient },
    });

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

    const setInputValue = (el: HTMLInputElement | HTMLSelectElement, val: string) => {
      const proto =
        el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const nameInput = container.querySelector<HTMLInputElement>("#product-name");
    const catSelect = container.querySelector<HTMLSelectElement>("#product-category");
    expect(nameInput).not.toBeNull();
    expect(catSelect).not.toBeNull();

    await act(async () => {
      if (nameInput) setInputValue(nameInput, "Ugreen USB-C Cable");
      if (catSelect) setInputValue(catSelect, "1");
    });

    const clickButton = (text: string) => {
      const btn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === text,
      );
      expect(btn).toBeDefined();
      btn?.click();
    };

    // Add option 1: Color (Black, White)
    await act(async () => clickButton("Add option"));
    await act(async () => {
      const opt0 = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (opt0) setInputValue(opt0, "Color");
    });
    for (const val of ["Black", "White"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
        if (valInput) setInputValue(valInput, val);
      });
      await act(async () => {
        const addButtons = [...container.querySelectorAll("button")].filter(
          (b) => b.textContent?.trim() === "Add value",
        );
        addButtons[0]?.click();
      });
    }

    // Add option 2: Length (1m, 2m)
    await act(async () => clickButton("Add option"));
    await act(async () => {
      const opt1 = container.querySelector<HTMLInputElement>("#product-option-name-1");
      if (opt1) setInputValue(opt1, "Length");
    });
    for (const val of ["1m", "2m"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-1");
        if (valInput) setInputValue(valInput, val);
      });
      await act(async () => {
        const addButtons = [...container.querySelectorAll("button")].filter(
          (b) => b.textContent?.trim() === "Add value",
        );
        addButtons[1]?.click();
      });
    }

    await flushUi();

    expect(container.textContent).toContain("4 variants");
    expect(container.textContent).toContain("Black / 1m");
    expect(container.textContent).toContain("Black / 2m");
    expect(container.textContent).toContain("White / 1m");
    expect(container.textContent).toContain("White / 2m");
    // No stock input anywhere on the form (AC3).
    expect(container.querySelector('input[name*="stock"]')).toBeNull();

    // Set individual prices on all 4 variants.
    const prices = ["3.00", "4.50", "3.50", "5.00"];
    for (let i = 0; i < prices.length; i++) {
      await act(async () => {
        const input = container.querySelector<HTMLInputElement>(`#product-variant-price-${i}`);
        expect(input).not.toBeNull();
        if (input) setInputValue(input, prices[i]);
      });
    }

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toEqual({
      name: "Ugreen USB-C Cable",
      categoryId: 1,
      warrantyDays: 7,
      flatDeliveryFee: null,
      description: null,
      options: [
        { name: "Color", values: ["Black", "White"] },
        { name: "Length", values: ["1m", "2m"] },
      ],
      variants: [
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "1m" },
          ],
          price: "3.00",
        },
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "2m" },
          ],
          price: "4.50",
        },
        {
          optionValues: [
            { optionName: "Color", value: "White" },
            { optionName: "Length", value: "1m" },
          ],
          price: "3.50",
        },
        {
          optionValues: [
            { optionName: "Color", value: "White" },
            { optionName: "Length", value: "2m" },
          ],
          price: "5.00",
        },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });
});

describe("EditProductPage with options and variants", () => {
  const cableDetail: ProductDetail = {
    id: 42,
    categoryId: 1,
    categoryName: "Mice",
    name: "Anker USB-C Cable",
    slug: "anker-usb-c-cable",
    description: "Braided cable",
    warrantyDays: 30,
    flatDeliveryFee: null,
    isActive: true,
    options: [
      {
        id: 10,
        name: "Color",
        position: 0,
        values: [
          { id: 100, value: "Black", position: 0 },
          { id: 101, value: "White", position: 1 },
        ],
      },
      {
        id: 11,
        name: "Length",
        position: 1,
        values: [
          { id: 110, value: "1m", position: 0 },
          { id: 111, value: "2m", position: 1 },
        ],
      },
    ],
    variants: [
      {
        id: 201,
        price: "4.00",
        stockOnHand: 8,
        isActive: true,
        optionValues: [
          { optionId: 10, optionName: "Color", optionValueId: 100, value: "Black" },
          { optionId: 11, optionName: "Length", optionValueId: 110, value: "1m" },
        ],
      },
      {
        id: 202,
        price: "6.00",
        stockOnHand: 0,
        isActive: true,
        optionValues: [
          { optionId: 10, optionName: "Color", optionValueId: 100, value: "Black" },
          { optionId: 11, optionName: "Length", optionValueId: 111, value: "2m" },
        ],
      },
      {
        id: 203,
        price: "4.25",
        stockOnHand: 3,
        isActive: true,
        optionValues: [
          { optionId: 10, optionName: "Color", optionValueId: 101, value: "White" },
          { optionId: 11, optionName: "Length", optionValueId: 110, value: "1m" },
        ],
      },
      {
        id: 204,
        price: "6.25",
        stockOnHand: 0,
        isActive: true,
        optionValues: [
          { optionId: 10, optionName: "Color", optionValueId: 101, value: "White" },
          { optionId: 11, optionName: "Length", optionValueId: 111, value: "2m" },
        ],
      },
    ],
  };

  test("loads existing variants with read-only stock, warns when removing a stocked value, and submits updated options/variants", async () => {
    let submittedBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
        }
        if (url.endsWith("/api/v1/staff/products/42") && init?.method === "PATCH") {
          submittedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(jsonResponse(cableDetail));
        }
        if (url.endsWith("/api/v1/staff/products/42")) {
          return Promise.resolve(jsonResponse(cableDetail));
        }
        if (url.includes("/api/v1/staff/products")) {
          return Promise.resolve(
            jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
          );
        }
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/42/edit"] }),
      context: { queryClient },
    });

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

    expect(container.textContent).toContain("4 variants");
    expect(container.textContent).toContain("8 on hand");
    expect(container.textContent).toContain("3 on hand");
    expect(container.querySelector('input[name*="stock"]')).toBeNull();

    const price0 = container.querySelector<HTMLInputElement>("#product-variant-price-0");
    expect(price0?.value).toBe("4.00");

    // Edit Black / 1m price from 4.00 to 4.75.
    await act(async () => {
      if (price0) {
        const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        descriptor?.set?.call(price0, "4.75");
        price0.dispatchEvent(new Event("input", { bubbles: true }));
        price0.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    // Remove White (White / 1m has 3 stock -> warning callout appears).
    await act(async () => {
      const removeWhite = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove White from Color"]',
      );
      expect(removeWhite).not.toBeNull();
      removeWhite?.click();
    });
    await flushUi();

    expect(container.textContent).toContain("2 variants");
    expect(container.textContent).toContain("1 existing variant with stock will be archived");

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toEqual({
      name: "Anker USB-C Cable",
      categoryId: 1,
      warrantyDays: 30,
      flatDeliveryFee: "",
      description: "Braided cable",
      options: [
        { name: "Color", values: ["Black"] },
        { name: "Length", values: ["1m", "2m"] },
      ],
      variants: [
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "1m" },
          ],
          price: "4.75",
        },
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "2m" },
          ],
          price: "6.00",
        },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });

  test("removing all options shows the single Price card with archived-stock warning and submits options: []", async () => {
    let submittedBody: Record<string, unknown> | null = null;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
        }
        if (url.endsWith("/api/v1/staff/products/42") && init?.method === "PATCH") {
          submittedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(jsonResponse({ ...cableDetail, options: [] }));
        }
        if (url.endsWith("/api/v1/staff/products/42")) {
          return Promise.resolve(jsonResponse(cableDetail));
        }
        if (url.includes("/api/v1/staff/products")) {
          return Promise.resolve(
            jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
          );
        }
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/42/edit"] }),
      context: { queryClient },
    });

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

    // Remove both Color and Length options.
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Remove option Color"]')
        ?.click();
    });
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Remove option Length"]')
        ?.click();
    });
    await flushUi();

    expect(container.textContent).toContain("2 existing variants with stock will be archived");
    const priceInput = container.querySelector<HTMLInputElement>("#product-price");
    expect(priceInput).not.toBeNull();
    expect(priceInput?.disabled).toBe(false);

    await act(async () => {
      if (priceInput) {
        const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
        descriptor?.set?.call(priceInput, "5.50");
        priceInput.dispatchEvent(new Event("input", { bubbles: true }));
        priceInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toEqual({
      name: "Anker USB-C Cable",
      categoryId: 1,
      price: "5.50",
      warrantyDays: 30,
      flatDeliveryFee: "",
      description: "Braided cable",
      options: [],
    });

    await act(async () => {
      root.unmount();
    });
  });
});
