import type { PublicProductDetail } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useCartStore } from "@/features/cart/cart-store";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const cableProduct: PublicProductDetail = {
  id: 10,
  name: "USB-C Braided Cable",
  slug: "usb-c-braided-cable",
  description: "100W fast charging.\nNylon braided jacket.",
  warrantyDays: 180,
  flatDeliveryFee: null,
  category: { id: 3, name: "Cables", slug: "cables" },
  options: [
    {
      id: 1,
      name: "Color",
      position: 0,
      values: [
        { id: 101, value: "Black", position: 0 },
        { id: 102, value: "White", position: 1 },
      ],
    },
    {
      id: 2,
      name: "Length",
      position: 1,
      values: [
        { id: 201, value: "1m", position: 0 },
        { id: 202, value: "2m", position: 1 },
      ],
    },
  ],
  variants: [
    {
      id: 1001,
      price: "5.00",
      availableStock: 0,
      optionValues: [
        { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
        { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
      ],
    },
    {
      id: 1002,
      price: "7.50",
      availableStock: 2,
      optionValues: [
        { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
        { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
      ],
    },
    {
      id: 1003,
      price: "5.00",
      availableStock: 8,
      optionValues: [
        { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
        { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
      ],
    },
    {
      id: 1004,
      price: "7.50",
      availableStock: 0,
      optionValues: [
        { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
        { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
      ],
    },
  ],
  photos: [
    {
      id: 50,
      url: "/media/products/10/first.webp",
      smallUrl: "/media/products/10/first-640.webp",
    },
    {
      id: 51,
      url: "/media/products/10/second.webp",
      smallUrl: "/media/products/10/second-640.webp",
    },
  ],
  thumbnailPhotoId: 51,
};

const singleVariantProduct: PublicProductDetail = {
  id: 20,
  name: "Monitor Arm",
  slug: "monitor-arm",
  description: "Holds monitors up to 9 kg.",
  warrantyDays: 7,
  flatDeliveryFee: "2.00",
  category: { id: 5, name: "Monitor Arms", slug: "monitor-arms" },
  options: [
    {
      id: 10,
      name: "Color",
      position: 0,
      values: [{ id: 1001, value: "Black", position: 0 }],
    },
  ],
  variants: [
    {
      id: 2001,
      price: "35.00",
      availableStock: 9,
      optionValues: [{ optionId: 10, optionName: "Color", optionValueId: 1001, value: "Black" }],
    },
  ],
  photos: [],
  thumbnailPhotoId: null,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": status >= 400 ? "application/problem+json" : "application/json",
    },
  });
}

let activeUnmount: (() => void) | null = null;

async function openProductPage(slug: string, response: Response) {
  vi.stubGlobal("fetch", async () => response.clone());
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [`/p/${slug}`] }),
    context: { queryClient },
  });
  await router.load();

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  activeUnmount = () => {
    act(() => {
      root.unmount();
    });
  };
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return { container, root, router, queryClient };
}

function findButtonByText(container: HTMLElement, text: string): HTMLButtonElement {
  const buttons = Array.from(container.querySelectorAll("button"));
  const found = buttons.find((btn) => btn.textContent?.trim() === text);
  if (!found) {
    throw new Error(
      `Button "${text}" not found. Available: ${buttons.map((b) => b.textContent?.trim()).join(", ")}`,
    );
  }
  return found;
}

describe("ProductPage (/p/$productSlug)", () => {
  beforeEach(() => {
    useCartStore.getState().clear();
    localStorage.clear();
  });

  afterEach(() => {
    activeUnmount?.();
    activeUnmount = null;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("pre-selects the first in-stock variant, updates price and stock when picking options, and shows warranty", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    // Pre-selected: Black / 2m (first in-stock variant: $7.50, 2 left)
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$7.50");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe("2 left");
    expect(container.textContent).toContain("Warranty 6 months from the day you buy");
    expect(container.textContent).toContain("100W fast charging.");

    // Thumbnail photo (#51) is selected initially in gallery; clicking first thumbnail switches main photo
    const mainImg = container.querySelector('[data-slot="photo-tile"] img') as HTMLImageElement;
    expect(mainImg?.getAttribute("src")).toBe("/media/products/10/second.webp");
    const firstThumb = container.querySelector(
      'button[aria-label="Photo 1 of 2"]',
    ) as HTMLButtonElement;
    await act(async () => {
      firstThumb.click();
    });
    expect(mainImg?.getAttribute("src")).toBe("/media/products/10/first.webp");

    // Pick Color = White -> with Length = 2m, White / 2m is $7.50 and Out of stock
    const whiteChip = findButtonByText(container, "White");
    await act(async () => {
      whiteChip.click();
    });
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$7.50");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe(
      "Out of stock",
    );

    // Pick Length = 1m -> White / 1m is $5 and In stock (8 available)
    const oneMeterChip = findButtonByText(container, "1m");
    await act(async () => {
      oneMeterChip.click();
    });
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$5");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe("In stock");
  });

  it("blocks adding an out-of-stock variant to the cart and allows adding an in-stock variant up to stock limit", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    // Switch to Black / 1m (out of stock)
    const oneMeterChip = findButtonByText(container, "1m");
    await act(async () => {
      oneMeterChip.click();
    });
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe(
      "Out of stock",
    );

    const oosButtons = Array.from(container.querySelectorAll("button")).filter(
      (btn) => btn.textContent?.trim() === "Out of stock",
    );
    expect(oosButtons.length).toBeGreaterThanOrEqual(1);
    for (const btn of oosButtons) {
      expect(btn.disabled).toBe(true);
      await act(async () => {
        btn.click();
      });
    }
    expect(useCartStore.getState().items).toEqual([]);

    // Switch back to Black / 2m (2 available) and add to cart twice -> caps at 2
    const twoMeterChip = findButtonByText(container, "2m");
    await act(async () => {
      twoMeterChip.click();
    });
    const addButton = findButtonByText(container, "Add to cart");
    expect(addButton.disabled).toBe(false);

    await act(async () => {
      addButton.click();
    });
    expect(useCartStore.getState().items).toEqual([{ variantId: 1002, quantity: 1 }]);

    await act(async () => {
      addButton.click();
    });
    expect(useCartStore.getState().items).toEqual([{ variantId: 1002, quantity: 2 }]);

    // At stock limit (2 of 2 in cart): button is disabled
    const limitButton = findButtonByText(container, "All available in cart");
    expect(limitButton.disabled).toBe(true);
  });

  it("hides the variant picker for a single active variant and shows flat delivery fee and warranty", async () => {
    const { container } = await openProductPage(
      singleVariantProduct.slug,
      jsonResponse(singleVariantProduct),
    );

    expect(container.querySelector('[data-slot="chip-group"]')).toBeNull();
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$35");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe("In stock");
    expect(container.textContent).toContain("Warranty 1 week from the day you buy");
    expect(container.textContent).toContain("Flat delivery fee $2 anywhere");

    const addButton = findButtonByText(container, "Add to cart");
    await act(async () => {
      addButton.click();
    });
    expect(useCartStore.getState().items).toEqual([{ variantId: 2001, quantity: 1 }]);
  });

  it("shows a clean not-found page when the product is archived or missing", async () => {
    const { container } = await openProductPage(
      "missing-item",
      jsonResponse({ title: "Not Found", status: 404, code: "NOT_FOUND" }, 404),
    );

    await act(async () => {
      await vi.waitFor(() => {
        expect(container.textContent).toContain("Product not found");
      });
    });
    expect(container.textContent).toContain("Back to store");
  });
});
