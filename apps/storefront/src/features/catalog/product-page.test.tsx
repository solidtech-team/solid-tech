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
    vi.useRealTimers();
    activeUnmount?.();
    activeUnmount = null;
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("pre-selects the first in-stock variant, updates price and stock when picking options, and shows warranty", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    // Pre-selected: Black / 2m (first in-stock variant: $7.50, 2 left in Black, 2m)
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$7.50");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe(
      "2 left in Black, 2m",
    );
    expect(container.querySelector('[data-testid="phone-variant-stock"]')?.textContent).toBe(
      "2 left",
    );
    expect(container.querySelector('[data-slot="badge"]')).toBeNull();
    expect(container.textContent).toContain("Warranty 6 months from the day you buy");
    expect(container.textContent).toContain("Delivery in Phnom Penh and provinces, or pick up");
    expect(container.textContent).toContain("About it");
    expect(container.textContent).toContain("100W fast charging.");

    // Thumbnail photo (#51) is selected initially in carousel; clicking first thumbnail switches active slide
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/second.webp");
    const firstThumb = container.querySelector(
      'button[aria-label="Photo 1 of 2"]',
    ) as HTMLButtonElement;
    await act(async () => {
      firstThumb.click();
    });
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/first.webp");

    // Pick Color = White -> with Length = 2m, White / 2m is $7.50 and Out of stock in White, 2m
    const whiteChip = findButtonByText(container, "White");
    await act(async () => {
      whiteChip.click();
    });
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$7.50");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe(
      "Out of stock in White, 2m",
    );
    expect(container.querySelector('[data-testid="phone-variant-stock"]')?.textContent).toBe(
      "Out of stock",
    );

    // Pick Length = 1m -> White / 1m is $5 and In stock (8 available)
    const oneMeterChip = findButtonByText(container, "1m");
    await act(async () => {
      oneMeterChip.click();
    });
    expect(container.querySelector('[data-testid="variant-price"]')?.textContent).toBe("$5");
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe("In stock");
    expect(container.querySelector('[data-testid="phone-variant-stock"]')?.textContent).toBe(
      "In stock",
    );
  });

  it("blocks adding an out-of-stock variant to the cart and allows adding an in-stock variant up to stock limit", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    // Switch to Black / 1m (out of stock)
    const oneMeterChip = findButtonByText(container, "1m");
    await act(async () => {
      oneMeterChip.click();
    });
    expect(container.querySelector('[data-testid="variant-stock"]')?.textContent).toBe(
      "Out of stock in Black, 1m",
    );
    expect(container.querySelector('[data-testid="phone-variant-stock"]')?.textContent).toBe(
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
    vi.useFakeTimers();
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
    expect(addButton.textContent?.trim()).toBe("Added");
    expect(addButton.querySelector('[data-slot="added-check"]')).not.toBeNull();
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();

    await act(async () => {
      addButton.click();
    });
    expect(useCartStore.getState().items).toEqual([{ variantId: 1002, quantity: 2 }]);
    expect(addButton.textContent?.trim()).toBe("Added");

    // After 2 seconds at stock limit (2 of 2 in cart): button becomes disabled "All available in cart"
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    const limitButton = findButtonByText(container, "All available in cart");
    expect(limitButton.disabled).toBe(true);
  });

  it("shows Added with a check for 2 seconds with no toast, and resets on variant switch", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    // Switch to White / 1m (8 in stock)
    const whiteChip = findButtonByText(container, "White");
    const oneMeterChip = findButtonByText(container, "1m");
    await act(async () => {
      whiteChip.click();
    });
    await act(async () => {
      oneMeterChip.click();
    });

    vi.useFakeTimers();
    const addButton = findButtonByText(container, "Add to cart");
    await act(async () => {
      addButton.click();
    });
    expect(addButton.textContent?.trim()).toBe("Added");
    expect(addButton.querySelector('[data-slot="added-check"]')).not.toBeNull();
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();

    // Still "Added" just before 2 seconds
    await act(async () => {
      vi.advanceTimersByTime(1999);
    });
    expect(addButton.textContent?.trim()).toBe("Added");

    // Reverts to "Add to cart" at 2 seconds
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(addButton.textContent?.trim()).toBe("Add to cart");
    expect(addButton.querySelector('[data-slot="added-check"]')).toBeNull();

    // Tapping again then switching variant clears "Added" immediately
    await act(async () => {
      addButton.click();
    });
    expect(addButton.textContent?.trim()).toBe("Added");

    const blackChip = findButtonByText(container, "Black");
    await act(async () => {
      blackChip.click();
    });
    expect(findButtonByText(container, "Out of stock").disabled).toBe(true);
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

  it("shows no thumbnail strip, arrows or dots for a single photo and a box outline for zero photos", async () => {
    const onePhotoProduct: PublicProductDetail = {
      ...singleVariantProduct,
      photos: [
        {
          id: 90,
          url: "/media/products/20/only.webp",
          smallUrl: "/media/products/20/only-640.webp",
        },
      ],
      thumbnailPhotoId: 90,
    };

    const { container: oneContainer } = await openProductPage(
      onePhotoProduct.slug,
      jsonResponse(onePhotoProduct),
    );
    expect(oneContainer.querySelector('[data-slot="photo-tile"] img')?.getAttribute("src")).toBe(
      "/media/products/20/only.webp",
    );
    expect(oneContainer.querySelector('button[aria-label="Previous photo"]')).toBeNull();
    expect(oneContainer.querySelector('button[aria-label="Next photo"]')).toBeNull();
    expect(oneContainer.querySelector('[data-slot="carousel-dots"]')).toBeNull();
    expect(oneContainer.querySelector('[aria-label="Product photos"]')).toBeNull();

    activeUnmount?.();
    activeUnmount = null;
    document.body.innerHTML = "";

    const { container: zeroContainer } = await openProductPage(
      singleVariantProduct.slug,
      jsonResponse(singleVariantProduct),
    );
    expect(zeroContainer.querySelector('[data-slot="photo-tile"] svg')).not.toBeNull();
    expect(zeroContainer.querySelector('[data-slot="photo-tile"] img')).toBeNull();
    expect(zeroContainer.querySelector('button[aria-label="Previous photo"]')).toBeNull();
    expect(zeroContainer.querySelector('[data-slot="carousel-dots"]')).toBeNull();
  });

  it("navigates carousel photos with arrows, keyboard and thumbnails and stops at both ends", async () => {
    const tenPhotos = Array.from({ length: 10 }, (_, i) => ({
      id: 500 + i,
      url: `/media/products/10/photo-${i + 1}.webp`,
      smallUrl: `/media/products/10/photo-${i + 1}-640.webp`,
    }));
    const manyPhotosProduct: PublicProductDetail = {
      ...cableProduct,
      photos: tenPhotos,
      thumbnailPhotoId: 500,
    };

    const { container } = await openProductPage(
      manyPhotosProduct.slug,
      jsonResponse(manyPhotosProduct),
    );

    const strip = container.querySelector('ul[aria-label="Product photos"]');
    expect(strip).not.toBeNull();
    const thumbs = container.querySelectorAll('[aria-label="Product photos"] button');
    const dots = container.querySelectorAll('[data-slot="carousel-dots"] > *');
    expect(thumbs).toHaveLength(10);
    expect(dots).toHaveLength(10);
    expect(container.querySelectorAll('[data-slot="carousel-dots"] button')).toHaveLength(0);
    for (const thumb of Array.from(thumbs)) {
      expect(thumb.getAttribute("role")).toBeNull();
      expect(thumb.parentElement?.tagName).toBe("LI");
    }

    // Starts on photo 1 of 10: previous buttons disabled, next buttons enabled
    const prevButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-label="Previous photo"]'),
    );
    const nextButtons = Array.from(
      container.querySelectorAll<HTMLButtonElement>('button[aria-label="Next photo"]'),
    );
    expect(prevButtons.length).toBe(2);
    expect(nextButtons.length).toBe(2);
    for (const btn of prevButtons) expect(btn.disabled).toBe(true);
    for (const btn of nextButtons) expect(btn.disabled).toBe(false);
    expect(container.textContent).toContain("Photo 1 of 10");

    // Next button advances to photo 2
    await act(async () => {
      nextButtons[0].click();
    });
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/photo-2.webp");
    expect(container.textContent).toContain("Photo 2 of 10");

    // Keyboard ArrowRight / ArrowLeft on the carousel track
    const track = container.querySelector('[data-slot="photo-carousel-track"]') as HTMLDivElement;
    expect(track.getAttribute("role")).toBe("group");
    expect(track.tabIndex).toBe(0);
    await act(async () => {
      track.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/photo-3.webp");
    expect(container.textContent).toContain("Photo 3 of 10");

    await act(async () => {
      track.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    });
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/photo-2.webp");

    // Jump to last photo via thumbnail -> next buttons disabled
    await act(async () => {
      (thumbs[9] as HTMLButtonElement).click();
    });
    expect(
      container.querySelector('[data-slot="photo-tile"][data-active] img')?.getAttribute("src"),
    ).toBe("/media/products/10/photo-10.webp");
    expect(container.textContent).toContain("Photo 10 of 10");
    for (const btn of nextButtons) expect(btn.disabled).toBe(true);
  });

  it("resets the carousel track to left 0 on open when the main photo is first", async () => {
    const tenPhotos = Array.from({ length: 10 }, (_, i) => ({
      id: 600 + i,
      url: `/media/products/10/photo-${i + 1}.webp`,
      smallUrl: `/media/products/10/photo-${i + 1}-640.webp`,
    }));
    const firstMainProduct: PublicProductDetail = {
      ...cableProduct,
      photos: tenPhotos,
      thumbnailPhotoId: 600,
    };

    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    const trackScrollCalls: Array<ScrollToOptions | undefined> = [];
    vi.spyOn(HTMLElement.prototype, "scrollTo").mockImplementation(function (
      this: HTMLElement,
      options?: ScrollToOptions | number,
    ) {
      if (
        this.getAttribute("data-slot") === "photo-carousel-track" &&
        typeof options === "object"
      ) {
        trackScrollCalls.push(options);
      }
    });

    await openProductPage(firstMainProduct.slug, jsonResponse(firstMainProduct));

    expect(trackScrollCalls).toContainEqual({ left: 0, behavior: "instant" });
  });

  it("scrolls only the thumbnail strip and never calls scrollIntoView when changing photos", async () => {
    const tenPhotos = Array.from({ length: 10 }, (_, i) => ({
      id: 700 + i,
      url: `/media/products/10/photo-${i + 1}.webp`,
      smallUrl: `/media/products/10/photo-${i + 1}-640.webp`,
    }));
    const manyPhotosProduct: PublicProductDetail = {
      ...cableProduct,
      photos: tenPhotos,
      thumbnailPhotoId: 700,
    };

    const scrollIntoViewSpy = vi.spyOn(Element.prototype, "scrollIntoView");
    const stripScrollBySpy = vi.fn();
    vi.spyOn(HTMLElement.prototype, "scrollBy").mockImplementation(function (
      this: HTMLElement,
      options?: ScrollToOptions | number,
    ) {
      if (this.getAttribute("aria-label") === "Product photos") {
        stripScrollBySpy(options);
      }
    });

    const { container } = await openProductPage(
      manyPhotosProduct.slug,
      jsonResponse(manyPhotosProduct),
    );

    const nextButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Next photo"]',
    )!;
    await act(async () => {
      nextButton.click();
    });

    expect(scrollIntoViewSpy).not.toHaveBeenCalled();
    expect(stripScrollBySpy).toHaveBeenCalled();
  });

  it("keeps the chosen photo active during a long smooth slide until scrolling settles", async () => {
    const tenPhotos = Array.from({ length: 10 }, (_, i) => ({
      id: 800 + i,
      url: `/media/products/10/photo-${i + 1}.webp`,
      smallUrl: `/media/products/10/photo-${i + 1}-640.webp`,
    }));
    const manyPhotosProduct: PublicProductDetail = {
      ...cableProduct,
      photos: tenPhotos,
      thumbnailPhotoId: 800,
    };

    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(600);
    vi.spyOn(HTMLElement.prototype, "scrollTo").mockImplementation(() => {});

    const { container } = await openProductPage(
      manyPhotosProduct.slug,
      jsonResponse(manyPhotosProduct),
    );

    const track = container.querySelector('[data-slot="photo-carousel-track"]') as HTMLDivElement;
    const thumbs = container.querySelectorAll<HTMLButtonElement>(
      '[aria-label="Product photos"] button',
    );

    vi.useFakeTimers();

    await act(async () => {
      thumbs[8].click();
    });
    expect(container.textContent).toContain("Photo 9 of 10");

    // Simulate a 600ms smooth slide firing scroll events every 100ms at intermediate positions
    for (let step = 1; step <= 6; step++) {
      await act(async () => {
        vi.advanceTimersByTime(100);
        track.scrollLeft = step * 600;
        track.dispatchEvent(new Event("scroll"));
      });
      expect(container.textContent).toContain("Photo 9 of 10");
    }

    // Slide reaches photo 9 (index 8 = 4800px) and stays quiet for 150ms
    await act(async () => {
      track.scrollLeft = 8 * 600;
      vi.advanceTimersByTime(150);
    });
    expect(container.textContent).toContain("Photo 9 of 10");
  });

  it("links back to the product's category directly above the product name", async () => {
    const { container } = await openProductPage(cableProduct.slug, jsonResponse(cableProduct));

    const breadcrumbLink = container.querySelector<HTMLAnchorElement>(
      'nav[aria-label="Breadcrumb"] a',
    );
    expect(breadcrumbLink).not.toBeNull();
    expect(breadcrumbLink?.textContent?.trim()).toBe("Cables");
    expect(breadcrumbLink?.getAttribute("href")).toBe("/c/cables");
  });
});
