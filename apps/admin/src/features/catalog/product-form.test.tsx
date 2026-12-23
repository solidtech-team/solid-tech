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
  variants: [
    { id: 10, price: "25.00", stockOnHand: 4, isActive: true, optionValues: [], photoIds: [] },
  ],
  archivedVariants: [],
  photos: [],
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

    // While categories are still in flight, the loading card stays visible instead of showing a
    // half-loaded select defaulting to "Pick a category". The first test also loads the page's
    // code, which takes longer on a slow machine.
    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("Loading product…"), {
        timeout: 4000,
      }),
    );
    await flushUi();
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
  test("1. adding the first option to a product with one price fills each new variant with that price", () => {
    const rows = buildVariantRows(
      [{ id: "opt-1", name: "Color", values: ["Black", "White"] }],
      [],
      { fallbackPrice: "9.00" },
    );

    expect(rows.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "Black", price: "9.00" },
      { label: "White", price: "9.00" },
    ]);
  });

  test("2. adding another option inherits the price of the row each new variant came from", () => {
    const lengthRows = buildVariantRows(
      [{ id: "opt-len", name: "Length", values: ["1m", "2m"] }],
      [],
      { fallbackPrice: "" },
    );
    const priced = lengthRows.map((row) => ({
      ...row,
      price: row.label === "1m" ? "4.00" : "6.00",
    }));

    const expanded = buildVariantRows(
      [
        { id: "opt-len", name: "Length", values: ["1m", "2m"] },
        { id: "opt-color", name: "Color", values: ["Black", "White"] },
      ],
      priced,
      { fallbackPrice: "9.00" },
    );

    expect(expanded.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m / Black", price: "4.00" },
      { label: "1m / White", price: "4.00" },
      { label: "2m / Black", price: "6.00" },
      { label: "2m / White", price: "6.00" },
    ]);
  });

  test("3. adding a value to an option on Edit product leaves new rows blank", () => {
    const initial = buildVariantRows(
      [
        { id: "opt-color", name: "Color", values: ["Black", "White"], saved: true },
        { id: "opt-len", name: "Length", values: ["1m", "2m"], saved: true },
      ],
      [],
      { fallbackPrice: "" },
    ).map((row) => ({
      ...row,
      price: row.label.endsWith("1m") ? "4.00" : "6.00",
    }));

    const expanded = buildVariantRows(
      [
        { id: "opt-color", name: "Color", values: ["Black", "White", "Red"], saved: true },
        { id: "opt-len", name: "Length", values: ["1m", "2m"], saved: true },
      ],
      initial,
      { fallbackPrice: "4.00" },
    );

    expect(expanded.find((row) => row.label === "Black / 1m")?.price).toBe("4.00");
    expect(expanded.find((row) => row.label === "Black / 2m")?.price).toBe("6.00");
    expect(expanded.find((row) => row.label === "Red / 1m")?.price).toBe("");
    expect(expanded.find((row) => row.label === "Red / 2m")?.price).toBe("");
  });

  test("4. adding a value to an unsaved option copies matching sibling rows' price, otherwise blank", () => {
    // New product: Price 5.00, Length 1m=5.00 and 2m=8.00, add Color=Black then White.
    const lengthRows = buildVariantRows(
      [{ id: "opt-len", name: "Length", values: ["1m", "2m"] }],
      [],
      { fallbackPrice: "5.00" },
    ).map((row) => (row.label === "2m" ? { ...row, price: "8.00" } : row));

    const withBlack = buildVariantRows(
      [
        { id: "opt-len", name: "Length", values: ["1m", "2m"] },
        { id: "opt-color", name: "Color", values: ["Black"] },
      ],
      lengthRows,
      { fallbackPrice: "5.00" },
    );
    expect(withBlack.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m / Black", price: "5.00" },
      { label: "2m / Black", price: "8.00" },
    ]);

    const withWhite = buildVariantRows(
      [
        { id: "opt-len", name: "Length", values: ["1m", "2m"] },
        { id: "opt-color", name: "Color", values: ["Black", "White"] },
      ],
      withBlack,
      { fallbackPrice: "5.00" },
    );
    expect(withWhite.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m / Black", price: "5.00" },
      { label: "1m / White", price: "5.00" },
      { label: "2m / Black", price: "8.00" },
      { label: "2m / White", price: "8.00" },
    ]);

    // Single unsaved option with differing prices (1m=5.00, 2m=8.00): adding 3m starts blank.
    const withThreeM = buildVariantRows(
      [{ id: "opt-len", name: "Length", values: ["1m", "2m", "3m"] }],
      lengthRows,
      { fallbackPrice: "5.00" },
    );
    expect(withThreeM.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m", price: "5.00" },
      { label: "2m", price: "8.00" },
      { label: "3m", price: "" },
    ]);

    // Single unsaved option with matching price (Black=9.00): adding White gets 9.00.
    const singleBlack = buildVariantRows(
      [{ id: "opt-color", name: "Color", values: ["Black"] }],
      [],
      { fallbackPrice: "9.00" },
    );
    const blackAndWhite = buildVariantRows(
      [{ id: "opt-color", name: "Color", values: ["Black", "White"] }],
      singleBlack,
      { fallbackPrice: "" },
    );
    expect(blackAndWhite.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "Black", price: "9.00" },
      { label: "White", price: "9.00" },
    ]);
  });

  test("4b. adding a second value to a new unsaved option on Edit product copies matching sibling prices", () => {
    const savedLengthRows = buildVariantRows(
      [{ id: "opt-len", name: "Length", values: ["1m", "2m"], saved: true }],
      [],
      { fallbackPrice: "" },
    ).map((row) => ({
      ...row,
      price: row.label === "1m" ? "4.00" : "6.00",
    }));

    const withBlack = buildVariantRows(
      [
        { id: "opt-len", name: "Length", values: ["1m", "2m"], saved: true },
        { id: "new-color", name: "Color", values: ["Black"], saved: false },
      ],
      savedLengthRows,
      { fallbackPrice: "4.00" },
    );
    expect(withBlack.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m / Black", price: "4.00" },
      { label: "2m / Black", price: "6.00" },
    ]);

    const withWhite = buildVariantRows(
      [
        { id: "opt-len", name: "Length", values: ["1m", "2m"], saved: true },
        { id: "new-color", name: "Color", values: ["Black", "White"], saved: false },
      ],
      withBlack,
      { fallbackPrice: "4.00" },
    );
    expect(withWhite.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "1m / Black", price: "4.00" },
      { label: "1m / White", price: "4.00" },
      { label: "2m / Black", price: "6.00" },
      { label: "2m / White", price: "6.00" },
    ]);
  });

  test("5. removing an option keeps the price only when all collapsed rows share the same price", () => {
    const matrix = buildVariantRows(
      [
        { id: "opt-color", name: "Color", values: ["Black", "White"] },
        { id: "opt-len", name: "Length", values: ["1m", "2m"] },
      ],
      [],
      { fallbackPrice: "" },
    ).map((row) => {
      if (row.label === "Black / 1m" || row.label === "Black / 2m") {
        return { ...row, price: "5.00" };
      }
      if (row.label === "White / 1m") return { ...row, price: "4.00" };
      return { ...row, price: "6.00" };
    });

    const collapsed = buildVariantRows(
      [{ id: "opt-color", name: "Color", values: ["Black", "White"] }],
      matrix,
      { fallbackPrice: "4.00" },
    );

    expect(collapsed.map((row) => ({ label: row.label, price: row.price }))).toEqual([
      { label: "Black", price: "5.00" },
      { label: "White", price: "" },
    ]);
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
                archivedVariants: [],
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

  test("renaming an unsaved option on New product keeps typed variant prices", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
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

    const setInput = (el: HTMLInputElement, val: string) => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const clickBtn = (text: string) => {
      const btn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === text,
      );
      expect(btn).toBeDefined();
      btn?.click();
    };

    await act(async () => clickBtn("Add option"));
    await act(async () => {
      const opt0 = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (opt0) setInput(opt0, "Color");
    });
    for (const val of ["Black", "White"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
        if (valInput) setInput(valInput, val);
      });
      await act(async () => clickBtn("Add value"));
    }
    await flushUi();

    await act(async () => {
      const p0 = container.querySelector<HTMLInputElement>("#product-variant-price-0");
      const p1 = container.querySelector<HTMLInputElement>("#product-variant-price-1");
      if (p0) setInput(p0, "4.00");
      if (p1) setInput(p1, "6.00");
    });

    // Rename unsaved option from Color -> Colour.
    await act(async () => {
      const opt0 = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (opt0) setInput(opt0, "Colour");
    });
    await flushUi();

    expect(container.querySelector<HTMLInputElement>("#product-variant-price-0")?.value).toBe(
      "4.00",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-1")?.value).toBe(
      "6.00",
    );

    await act(async () => {
      root.unmount();
    });
  });

  test("refuses saving a new product with no option and tells the admin to add one", async () => {
    let submitted = false;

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
          submitted = true;
          return Promise.resolve(jsonResponse(sampleProduct, 201));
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

    const setEl = (el: HTMLInputElement | HTMLSelectElement, val: string) => {
      const proto =
        el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    expect(container.querySelector("#product-price")).toBeNull();

    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-name");
      const catSelect = container.querySelector<HTMLSelectElement>("#product-category");
      if (nameInput) setEl(nameInput, "Braided Cable");
      if (catSelect) setEl(catSelect, "1");
    });

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submitted).toBe(false);
    expect(container.textContent).toContain("Add at least one option.");
    expect(container.querySelector('a[href="#product-options-card"]')).not.toBeNull();

    await act(async () => {
      root.unmount();
    });
  });

  test("blocks Save when a value input still has uncommitted text and shows guidance", async () => {
    let submitted = false;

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
          submitted = true;
          return Promise.resolve(jsonResponse(sampleProduct, 201));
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

    const setEl = (el: HTMLInputElement | HTMLSelectElement, val: string) => {
      const proto =
        el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const clickBtn = (text: string) => {
      const btn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === text,
      );
      expect(btn).toBeDefined();
      btn?.click();
    };

    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-name");
      const catSelect = container.querySelector<HTMLSelectElement>("#product-category");
      if (nameInput) setEl(nameInput, "Cable");
      if (catSelect) setEl(catSelect, "1");
    });

    await act(async () => clickBtn("Add option"));
    await act(async () => {
      const opt0 = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (opt0) setEl(opt0, "Color");
    });
    await act(async () => {
      const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
      if (valInput) setEl(valInput, "Black");
    });
    await act(async () => clickBtn("Add value"));
    await flushUi();

    await act(async () => {
      const p0 = container.querySelector<HTMLInputElement>("#product-variant-price-0");
      if (p0) setEl(p0, "4.00");
    });

    // Type "White" without pressing Add value, then submit.
    await act(async () => {
      const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
      if (valInput) setEl(valInput, "White");
    });
    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submitted).toBe(false);
    expect(container.textContent).toContain('Press "Add value" to add "White", or clear the box.');
    expect(container.querySelector('a[href="#product-option-value-0"]')).not.toBeNull();

    await act(async () => {
      root.unmount();
    });
  });

  test("omits single Price card on New product, uses one price input per variant, and gives remove-value chips a tap-target button", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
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

    // 1. New product has no single-variant Price card; Options card is rendered directly.
    expect(container.querySelector("#product-price")).toBeNull();
    expect(container.querySelector("#product-options-card")).not.toBeNull();

    const setInput = (el: HTMLInputElement, val: string) => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    const clickBtn = (text: string) => {
      const btn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === text,
      );
      expect(btn).toBeDefined();
      btn?.click();
    };

    await act(async () => clickBtn("Add option"));
    await act(async () => {
      const opt0 = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (opt0) setInput(opt0, "Color");
    });
    await act(async () => {
      const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
      if (valInput) setInput(valInput, "Black");
    });
    await act(async () => clickBtn("Add value"));
    await flushUi();

    // 2. Remove-value chip button uses tap-target token for 44px hit area.
    const removeBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove Black from Color"]',
    );
    expect(removeBtn).not.toBeNull();
    expect(removeBtn?.className).toContain("tap-target");

    // 3. Only one price input per variant (no separate mobile duplicate input), full-width on phones.
    expect(container.querySelectorAll('input[id^="product-variant-price-"]')).toHaveLength(1);
    const variantPriceInput = container.querySelector<HTMLInputElement>("#product-variant-price-0");
    expect(variantPriceInput).not.toBeNull();
    expect(container.querySelector("#product-variant-price-mobile-0")).toBeNull();
    expect(variantPriceInput?.parentElement?.className).toContain("w-full");
    expect(variantPriceInput?.parentElement?.parentElement?.className).toContain("w-full");
    expect(variantPriceInput?.parentElement?.parentElement?.className).toContain("md:w-32");
    // Variant · Stock · Price: the price input comes after the stock.
    const row = variantPriceInput!.closest("li")!;
    const stock = [...row.querySelectorAll("span")].find((el) =>
      el.textContent?.endsWith("on hand"),
    )!;
    expect(
      stock.compareDocumentPosition(variantPriceInput!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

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
    photos: [],
    archivedVariants: [],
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
        photoIds: [],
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
        photoIds: [],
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
        photoIds: [],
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
        photoIds: [],
      },
    ],
  };

  test("loads existing variants with read-only stock, blocks removing stocked options/values with reasons, and allows removing 0-stock values", async () => {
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
    // Saved options render their name as plain text, not an editable input.
    expect(container.querySelector("#product-option-name-0")).toBeNull();
    expect(container.querySelector("#product-option-name-1")).toBeNull();

    // Options with stocked variants cannot be removed, and the form says why.
    const removeColorOpt = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove option Color"]',
    );
    const removeLengthOpt = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove option Length"]',
    );
    expect(removeColorOpt?.disabled).toBe(true);
    expect(removeLengthOpt?.disabled).toBe(true);
    expect(container.textContent).toContain("Can't remove while variants have stock.");
    expect(container.textContent).toContain("Values with stock on hand can't be removed.");

    // Values with stock (Black, White, 1m) have disabled remove buttons.
    expect(
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="Black has stock and can\'t be removed"]',
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="White has stock and can\'t be removed"]',
      )?.disabled,
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="1m has stock and can\'t be removed"]',
      )?.disabled,
    ).toBe(true);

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

    // Remove 2m (both Black / 2m and White / 2m have 0 stock -> allowed).
    await act(async () => {
      const remove2m = container.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove 2m from Length"]',
      );
      expect(remove2m).not.toBeNull();
      expect(remove2m?.disabled).toBe(false);
      remove2m?.click();
    });
    await flushUi();

    expect(container.textContent).toContain("2 variants");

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
        { name: "Color", values: ["Black", "White"] },
        { name: "Length", values: ["1m"] },
      ],
      variants: [
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "1m" },
          ],
          price: "4.75",
          archived: false,
        },
        {
          optionValues: [
            { optionName: "Color", value: "White" },
            { optionName: "Length", value: "1m" },
          ],
          price: "4.25",
          archived: false,
        },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });

  test("blocks removing a product's last option and allows removing a non-last option when all variants have 0 stock", async () => {
    const zeroStockCable: ProductDetail = {
      ...cableDetail,
      variants: cableDetail.variants.map((v) => ({ ...v, stockOnHand: 0 })),
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
        }
        if (url.endsWith("/api/v1/staff/products/42")) {
          return Promise.resolve(jsonResponse(zeroStockCable));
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

    // With 0 stock and 2 options, removing Length is allowed.
    const removeLength = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove option Length"]',
    );
    expect(removeLength?.disabled).toBe(false);
    await act(async () => {
      removeLength?.click();
    });
    await flushUi();

    // Now Color is the last option: Remove is disabled and the form explains why.
    const removeColor = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove option Color"]',
    );
    expect(removeColor?.disabled).toBe(true);
    expect(container.textContent).toContain("A product's last option can't be removed.");

    await act(async () => {
      root.unmount();
    });
  });

  test("removing a zero-stock saved option and adding it back by name restores saved prices", async () => {
    const zeroStockCable: ProductDetail = {
      ...cableDetail,
      variants: cableDetail.variants.map((v) => ({ ...v, stockOnHand: 0 })),
    };

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session")) {
          return Promise.resolve(jsonResponse(adminSession));
        }
        if (url.endsWith("/api/v1/staff/categories")) {
          return Promise.resolve(jsonResponse(sampleCategories));
        }
        if (url.endsWith("/api/v1/staff/products/42")) {
          return Promise.resolve(jsonResponse(zeroStockCable));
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

    const setInput = (el: HTMLInputElement, val: string) => {
      const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    // 1. Remove zero-stock saved option Length.
    await act(async () => {
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Remove option Length"]')
        ?.click();
    });
    await flushUi();

    // 2. Add a new option named " length " with 1m and 2m -> matches removed saved option Length.
    await act(async () => {
      const addBtn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Add option",
      );
      addBtn?.click();
    });
    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-option-name-1");
      expect(nameInput).not.toBeNull();
      if (nameInput) setInput(nameInput, " length ");
    });
    for (const val of ["1m", "2m"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-1");
        if (valInput) setInput(valInput, val);
      });
      await act(async () => {
        const addValBtns = [...container.querySelectorAll("button")].filter(
          (b) => b.textContent?.trim() === "Add value",
        );
        addValBtns[1]?.click();
      });
    }
    await flushUi();

    // All 4 saved prices are restored.
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-0")?.value).toBe(
      "4.00",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-1")?.value).toBe(
      "6.00",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-2")?.value).toBe(
      "4.25",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-3")?.value).toBe(
      "6.25",
    );

    // 3. Typing a saved option name still in the list ("Color") fails duplicate validation.
    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-option-name-1");
      if (nameInput) setInput(nameInput, "Color");
    });
    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();
    expect(container.textContent).toContain('Option "Color" is already listed.');

    await act(async () => {
      root.unmount();
    });
  });

  test("adding a new option to a stocked product asks which value holds the current stock and submits existingStockValue", async () => {
    let submittedBody: Record<string, unknown> | null = null;
    const micDetail: ProductDetail = {
      id: 43,
      categoryId: 1,
      categoryName: "Mice",
      name: "USB Microphone",
      slug: "usb-microphone",
      description: null,
      warrantyDays: 180,
      flatDeliveryFee: null,
      isActive: true,
      options: [
        {
          id: 11,
          name: "Color",
          position: 0,
          values: [{ id: 101, value: "Black", position: 0 }],
        },
      ],
      variants: [
        {
          id: 501,
          price: "25.00",
          stockOnHand: 5,
          isActive: true,
          optionValues: [{ optionId: 11, optionName: "Color", optionValueId: 101, value: "Black" }],
          photoIds: [],
        },
      ],
      archivedVariants: [],
      photos: [],
    };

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
        if (url.endsWith("/api/v1/staff/products/43") && init?.method === "PATCH") {
          submittedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(jsonResponse(micDetail));
        }
        if (url.endsWith("/api/v1/staff/products/43")) {
          return Promise.resolve(jsonResponse(micDetail));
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
      history: createMemoryHistory({ initialEntries: ["/products/43/edit"] }),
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

    const setEl = (el: HTMLInputElement | HTMLSelectElement, val: string) => {
      const proto =
        el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    await act(async () => {
      const addBtn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Add option",
      );
      addBtn?.click();
    });
    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-option-name-1");
      if (nameInput) setEl(nameInput, "Length");
    });
    for (const val of ["1m", "2m"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-1");
        if (valInput) setEl(valInput, val);
      });
      await act(async () => {
        const addValBtns = [...container.querySelectorAll("button")].filter(
          (b) => b.textContent?.trim() === "Add value",
        );
        addValBtns[1]?.click();
      });
    }
    await flushUi();

    // Form asks which Length value holds the current stock and blocks submit until picked.
    const stockSelect = container.querySelector<HTMLSelectElement>("#product-option-stock-value-1");
    expect(stockSelect).not.toBeNull();
    expect(container.textContent).toContain("Which Length is the current stock?");

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();
    expect(submittedBody).toBeNull();
    expect(container.textContent).toContain("Pick which Length value has the current stock.");

    // Pick "1m": Black / 1m shows 5 on hand, Black / 2m shows 0 on hand, both inherit $25.00.
    await act(async () => {
      if (stockSelect) setEl(stockSelect, "1m");
    });
    await flushUi();

    expect(container.textContent).toContain("5 on hand");
    expect(container.textContent).toContain("0 on hand");
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-0")?.value).toBe(
      "25.00",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-1")?.value).toBe(
      "25.00",
    );

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toMatchObject({
      options: [
        { name: "Color", values: ["Black"] },
        { name: "Length", values: ["1m", "2m"], existingStockValue: "1m" },
      ],
      variants: [
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "1m" },
          ],
          price: "25.00",
        },
        {
          optionValues: [
            { optionName: "Color", value: "Black" },
            { optionName: "Length", value: "2m" },
          ],
          price: "25.00",
        },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });

  test("editing a legacy optionless product with stock adds its first option the same way", async () => {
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
        if (url.endsWith("/api/v1/staff/products/1") && init?.method === "PATCH") {
          submittedBody = JSON.parse(typeof init.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(jsonResponse(sampleProduct));
        }
        if (url.endsWith("/api/v1/staff/products/1")) {
          return Promise.resolve(jsonResponse(sampleProduct));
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

    expect(container.querySelector("#product-price")).toBeNull();
    expect(container.textContent).toContain("This product was saved without options.");

    // Saving a change before adding an option is refused.
    await act(async () => {
      const name = container.querySelector<HTMLInputElement>("#product-name")!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
        name,
        "Smallwolf Mouse 2",
      );
      name.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();
    expect(submittedBody).toBeNull();
    expect(container.textContent).toContain("Add at least one option.");

    const setEl = (el: HTMLInputElement | HTMLSelectElement, val: string) => {
      const proto =
        el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
      descriptor?.set?.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };

    await act(async () => {
      const addBtn = [...container.querySelectorAll("button")].find(
        (b) => b.textContent?.trim() === "Add option",
      );
      addBtn?.click();
    });
    await act(async () => {
      const nameInput = container.querySelector<HTMLInputElement>("#product-option-name-0");
      if (nameInput) setEl(nameInput, "Color");
    });
    for (const val of ["Black", "White"]) {
      await act(async () => {
        const valInput = container.querySelector<HTMLInputElement>("#product-option-value-0");
        if (valInput) setEl(valInput, val);
      });
      await act(async () => {
        const addValBtn = [...container.querySelectorAll("button")].find(
          (b) => b.textContent?.trim() === "Add value",
        );
        addValBtn?.click();
      });
    }
    await flushUi();

    const stockSelect = container.querySelector<HTMLSelectElement>("#product-option-stock-value-0");
    expect(stockSelect).not.toBeNull();
    await act(async () => {
      if (stockSelect) setEl(stockSelect, "Black");
    });
    await flushUi();

    expect(container.textContent).toContain("4 on hand");
    expect(container.textContent).toContain("0 on hand");
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-0")?.value).toBe(
      "25.00",
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-1")?.value).toBe(
      "25.00",
    );

    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toMatchObject({
      options: [{ name: "Color", values: ["Black", "White"], existingStockValue: "Black" }],
      variants: [
        { optionValues: [{ optionName: "Color", value: "Black" }], price: "25.00" },
        { optionValues: [{ optionName: "Color", value: "White" }], price: "25.00" },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });
});

describe("EditProductPage archive and unarchive", () => {
  const twoVariantProduct: ProductDetail = {
    id: 55,
    categoryId: 1,
    categoryName: "Mice",
    name: "Braided Cable",
    slug: "braided-cable",
    description: "Durable cable",
    warrantyDays: 90,
    flatDeliveryFee: null,
    isActive: true,
    options: [
      {
        id: 1,
        name: "Color",
        position: 0,
        values: [
          { id: 10, value: "Black", position: 0 },
          { id: 11, value: "White", position: 1 },
        ],
      },
    ],
    variants: [
      {
        id: 100,
        price: "5.00",
        stockOnHand: 4,
        isActive: true,
        optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 10, value: "Black" }],
        photoIds: [],
      },
      {
        id: 101,
        price: "5.50",
        stockOnHand: 0,
        isActive: true,
        optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 11, value: "White" }],
        photoIds: [],
      },
    ],
    archivedVariants: [],
    photos: [],
    thumbnailPhotoId: null,
  };

  test("confirms before archiving a product and shows no Delete button", async () => {
    let archivedCalled = false;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method?.toUpperCase() ?? "GET";
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(sampleCategories));
        if (url.endsWith("/api/v1/staff/products/55/archive") && method === "POST") {
          archivedCalled = true;
          return Promise.resolve(jsonResponse({ ...twoVariantProduct, isActive: false }));
        }
        if (url.endsWith("/api/v1/staff/products/55/links"))
          return Promise.resolve(jsonResponse({ items: [] }));
        if (url.endsWith("/api/v1/staff/products/55"))
          return Promise.resolve(jsonResponse(twoVariantProduct));
        if (url.includes("/api/v1/staff/products"))
          return Promise.resolve(
            jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
          );
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/55/edit"] }),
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

    expect(container.textContent).not.toContain("Delete");

    const archiveButton = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Archive product",
    );
    expect(archiveButton).toBeDefined();

    await act(async () => {
      archiveButton?.click();
    });
    await flushUi();

    const dialog = document.querySelector('[role="alertdialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Archive Braided Cable?");
    expect(archivedCalled).toBe(false);

    const confirmButton = [...(dialog?.querySelectorAll("button") ?? [])].find(
      (b) => b.textContent?.trim() === "Archive product",
    );
    await act(async () => {
      confirmButton?.click();
    });
    await flushUi();

    expect(archivedCalled).toBe(true);

    await act(async () => {
      root.unmount();
    });
  });

  test("toggles variant archive state locally and submits archived flags on Save, including archiving all variants", async () => {
    let submittedBody: Record<string, unknown> | null = null;
    const calls: string[] = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method?.toUpperCase() ?? "GET";
        calls.push(`${method} ${url}`);
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(sampleCategories));
        if (url.endsWith("/api/v1/staff/products/55/links"))
          return Promise.resolve(jsonResponse({ items: [] }));
        if (url.endsWith("/api/v1/staff/products/55") && method === "PATCH") {
          submittedBody = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as Record<
            string,
            unknown
          >;
          return Promise.resolve(jsonResponse(twoVariantProduct));
        }
        if (url.endsWith("/api/v1/staff/products/55"))
          return Promise.resolve(jsonResponse(twoVariantProduct));
        if (url.includes("/api/v1/staff/products"))
          return Promise.resolve(
            jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
          );
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/55/edit"] }),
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

    const archiveWhite = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Archive White"]',
    );
    const archiveBlack = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Archive Black"]',
    );
    expect(archiveWhite).not.toBeNull();
    expect(archiveBlack).not.toBeNull();

    // Archive both variants locally — no API call happens until Save.
    const callsBeforeToggle = calls.length;
    await act(async () => {
      archiveWhite?.click();
      archiveBlack?.click();
    });
    await flushUi();

    expect(calls.length).toBe(callsBeforeToggle);
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-0")?.disabled).toBe(
      true,
    );
    expect(container.querySelector<HTMLInputElement>("#product-variant-price-1")?.disabled).toBe(
      true,
    );
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-label="Unarchive Black"]'),
    ).not.toBeNull();

    // Save sends archived: true on both variants while preserving the option.
    await act(async () => {
      const form = container.querySelector("form");
      form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await flushUi();

    expect(submittedBody).toMatchObject({
      options: [{ name: "Color", values: ["Black", "White"] }],
      variants: [
        { optionValues: [{ optionName: "Color", value: "Black" }], price: "5.00", archived: true },
        { optionValues: [{ optionName: "Color", value: "White" }], price: "5.50", archived: true },
      ],
    });

    await act(async () => {
      root.unmount();
    });
  });

  test("shows Archived badge, Unarchive callout (with 409 feedback), disabled variant Unarchive, and read-only removed-option archived variants", async () => {
    const archivedProduct: ProductDetail = {
      ...twoVariantProduct,
      isActive: false,
      variants: [twoVariantProduct.variants[0]],
      archivedVariants: [
        {
          ...twoVariantProduct.variants[1],
          isActive: false,
        },
        {
          id: 199,
          price: "4.00",
          stockOnHand: 0,
          isActive: false,
          optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 99, value: "Red" }],
          photoIds: [],
        },
      ],
    };

    let unarchiveCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method?.toUpperCase() ?? "GET";
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(sampleCategories));
        if (url.endsWith("/api/v1/staff/products/55/links"))
          return Promise.resolve(jsonResponse({ items: [] }));
        if (url.endsWith("/api/v1/staff/products/55/unarchive") && method === "POST") {
          unarchiveCalls += 1;
          return Promise.resolve(
            jsonResponse(
              {
                status: 409,
                code: "CATEGORY_ARCHIVED",
                detail: "Unarchive or change the product's category first.",
              },
              409,
            ),
          );
        }
        if (url.endsWith("/api/v1/staff/products/55"))
          return Promise.resolve(jsonResponse(archivedProduct));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/products/55/edit"] }),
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

    // Header has Archived badge beside h1, and archived banner has Unarchive product button.
    const header = container.querySelector("header");
    expect(header?.textContent).toContain("Edit Braided Cable");
    expect(header?.textContent).toContain("Archived");
    expect(container.textContent).toContain("This product is archived");

    // In-matrix archived variant (White) has Unarchive disabled while product is archived.
    const unarchiveWhite = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Unarchive White"]',
    );
    expect(unarchiveWhite?.disabled).toBe(true);

    // Removed-option archived variant (Red) appears in read-only Archived variants card with no Unarchive button.
    expect(container.textContent).toContain("Archived variants");
    expect(container.textContent).toContain("Red");
    expect(container.querySelector('button[aria-label="Unarchive Red"]')).toBeNull();

    // Clicking Unarchive product sends POST and displays CATEGORY_ARCHIVED error cleanly.
    const unarchiveProductBtn = [...container.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Unarchive product",
    );
    expect(unarchiveProductBtn).toBeDefined();
    await act(async () => {
      unarchiveProductBtn?.click();
    });
    await flushUi();

    expect(unarchiveCalls).toBe(1);
    expect(container.textContent).toContain("category is archived");

    await act(async () => {
      root.unmount();
    });
  });
});
