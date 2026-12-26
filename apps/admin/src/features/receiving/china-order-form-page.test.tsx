import type {
  ChinaOrderDetail,
  ChinaOrderPreviewResponse,
  CnyTopupListResponse,
  ProductLinkList,
  VariantSearchPage,
} from "@solid-tech/api-client";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ChinaOrderForm } from "@/features/receiving/china-order-form";
import {
  ChinaOrderCreatePage,
  ChinaOrderEditPage,
} from "@/features/receiving/china-order-form-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const variantsPage: VariantSearchPage = {
  items: [
    {
      variantId: 10,
      productId: 1,
      productName: "Smallwolf Mouse",
      variantLabel: "Black",
      price: "25.00",
      availableStock: 5,
    },
  ],
  page: 0,
  size: 12,
  totalItems: 1,
  totalPages: 1,
};

const productLinks: ProductLinkList = {
  items: [
    {
      id: 77,
      productId: 1,
      variantId: null,
      platform: "pinduoduo",
      url: "https://mobile.yangkeduo.com/goods.html?goods_id=123",
      isCurrent: true,
      replacedAt: null,
      replacedBy: null,
      replacedByName: null,
      replacedReason: null,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": status >= 400 ? "application/problem+json" : "application/json",
    },
  });
}

async function flushUi(rounds = 8, delayMs = 15) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    });
  }
}

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  act(() => {
    const proto =
      input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    descriptor?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

const savedOrder: ChinaOrderDetail = {
  id: 7,
  platform: "pinduoduo",
  platformOrderNo: "PDD-777",
  status: "ordered",
  orderedOn: "2026-12-20",
  cnyPerUsd: "6.857710",
  subtotalCny: "1000.00",
  chinaShippingCny: null,
  totalCny: "1000.00",
  totalUsd: "145.82",
  note: null,
  editable: true,
  cancellable: true,
  totalIncreaseLocked: false,
  items: [
    {
      id: 1,
      variantId: 10,
      productId: 1,
      productName: "Smallwolf Mouse",
      variantLabel: "Black",
      productLinkId: null,
      productLinkUrl: null,
      quantity: 10,
      unitPriceCny: "100.00",
      lineTotalCny: "1000.00",
    },
  ],
  trackingNumbers: [],
  createdBy: 1,
  createdByName: "Chanthy Admin",
  createdAt: "2026-12-20T08:00:00Z",
};

/** Answers every request the form makes. `saves` lists the methods of the save requests. */
function stubOrderApi() {
  const saves: string[] = [];
  let previewGate: Promise<void> = Promise.resolve();
  globalThis.fetch = vi.fn(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/api/v1/staff/cny-topups")) {
      return jsonResponse({
        balance: { cnyBalance: "2000.00", usdValue: "291.64", averageRate: "6.857710" },
        items: [],
      });
    }
    if (url.includes("/api/v1/staff/products/1/links")) return jsonResponse({ items: [] });
    if (url.includes("/api/v1/staff/variants/search")) return jsonResponse(variantsPage);
    if (url.includes("/api/v1/staff/china-orders/preview")) {
      await previewGate;
      return jsonResponse({
        subtotalCny: "1000.00",
        chinaShippingCny: "0.00",
        totalCny: "1000.00",
        rate: "6.857710",
        totalUsd: "145.82",
        currentCnyBalance: "2000.00",
        remainingCnyBalance: "2000.00",
        shortfallCny: null,
        hasEnoughBalance: true,
        totalIncreaseLocked: false,
      } satisfies ChinaOrderPreviewResponse);
    }
    if (url.includes("/api/v1/staff/china-orders") && init?.method !== "GET") {
      saves.push(init?.method ?? "");
      return jsonResponse(savedOrder);
    }
    return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
  }) as typeof fetch;
  return {
    saves,
    /** The next previews wait until the returned function is called. */
    holdPreview: () => {
      let release = () => {};
      previewGate = new Promise((resolve) => {
        release = resolve;
      });
      return release;
    },
  };
}

async function clickButton(container: Element, label: string) {
  const button = Array.from(container.querySelectorAll("button")).find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  act(() => button!.click());
  await flushUi();
}

function renderOrderForm({
  order,
  onSaved = () => {},
  onCancel = () => {},
}: {
  order?: ChinaOrderDetail;
  onSaved?: (id: number) => void;
  onCancel?: () => void;
}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders",
    component: () => <div>Orders list</div>,
  });
  const newRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/new",
    component: () => <ChinaOrderForm onSaved={onSaved} onCancel={onCancel} />,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id",
    component: () => <div>Order detail</div>,
  });
  const editRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id/edit",
    component: () => <ChinaOrderForm order={order} onSaved={onSaved} onCancel={onCancel} />,
  });

  const router = createRouter({
    routeTree: rootRoute.addChildren(
      order ? [listRoute, detailRoute, editRoute] : [listRoute, newRoute, detailRoute],
    ),
    history: createMemoryHistory({
      initialEntries: [order ? `/buying/orders/${order.id}/edit` : "/buying/orders/new"],
    }),
  });

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });

  return {
    container,
    router,
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe("ChinaOrderForm", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = "";
  });

  test("shows server preview next to Save, offers inline Add top-up on 409, and saves after topping up", async () => {
    let balanceState: CnyTopupListResponse = {
      balance: { cnyBalance: "100.00", usdValue: "15.24", averageRate: "6.561680" },
      items: [],
    };
    let toppedUp = false;
    const createdPayloads: unknown[] = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/staff/cny-topups") && method === "GET") {
        return jsonResponse(balanceState);
      }
      if (url.includes("/api/v1/staff/cny-topups") && method === "POST") {
        toppedUp = true;
        balanceState = {
          balance: { cnyBalance: "2170.00", usdValue: "315.24", averageRate: "6.883644" },
          items: [],
        };
        return jsonResponse(
          {
            id: 2,
            toppedUpOn: "2026-12-23",
            usdAmount: "300.00",
            cnyAmount: "2070.00",
            rate: "6.900000",
            note: null,
            editable: true,
            createdBy: 1,
            createdByName: "Chanthy Admin",
            createdAt: "2026-12-23T08:00:00Z",
          },
          201,
        );
      }
      if (url.includes("/api/v1/staff/variants/search")) {
        return jsonResponse(variantsPage);
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse(productLinks);
      }
      if (url.includes("/api/v1/staff/china-orders/preview") && method === "POST") {
        return jsonResponse({
          subtotalCny: "1000.00",
          chinaShippingCny: "0.00",
          totalCny: "1000.00",
          rate: balanceState.balance.averageRate,
          totalUsd: toppedUp ? "145.27" : "152.40",
          currentCnyBalance: balanceState.balance.cnyBalance,
          remainingCnyBalance: toppedUp ? "1170.00" : "-900.00",
          shortfallCny: toppedUp ? null : "900.00",
          hasEnoughBalance: toppedUp,
          totalIncreaseLocked: false,
        } satisfies ChinaOrderPreviewResponse);
      }
      if (url.includes("/api/v1/staff/china-orders") && method === "POST") {
        createdPayloads.push(JSON.parse(String(init?.body)));
        if (!toppedUp) {
          return jsonResponse(
            { status: 409, code: "INSUFFICIENT_CNY_BALANCE", detail: "Not enough" },
            409,
          );
        }
        return jsonResponse(
          {
            id: 99,
            platform: "pinduoduo",
            platformOrderNo: "261223-123456",
            status: "ordered",
            orderedOn: "2026-12-23",
            cnyPerUsd: "6.883644",
            subtotalCny: "1000.00",
            chinaShippingCny: null,
            totalCny: "1000.00",
            totalUsd: "145.27",
            note: null,
            editable: true,
            cancellable: true,
            totalIncreaseLocked: false,
            items: [],
            trackingNumbers: [],
            createdBy: 1,
            createdByName: "Chanthy Admin",
            createdAt: "2026-12-23T08:05:00Z",
          } satisfies ChinaOrderDetail,
          201,
        );
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const onSaved = vi.fn();
    const view = renderOrderForm({ onSaved });
    await flushUi();

    expect(view.container.textContent).toContain("¥100.00");
    expect(view.container.textContent).toContain("Check it matches Pinduoduo.");

    const variantBtn = Array.from(view.container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Smallwolf Mouse"),
    );
    expect(variantBtn).toBeDefined();
    act(() => variantBtn!.click());
    await flushUi();

    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!,
      "261223-123456",
    );
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-items-0-quantity")!,
      "10",
    );
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-items-0-unitPriceCny")!,
      "100.00",
    );
    setInputValue(
      view.container.querySelector<HTMLSelectElement>("#china-order-items-0-productLinkId")!,
      "77",
    );

    // Wait for debounced server preview
    await flushUi(8, 40);
    expect(view.container.textContent).toContain("Total ¥1,000.00");
    expect(view.container.textContent).toContain("Short by ¥900.00.");

    // First submit fails with 409 INSUFFICIENT_CNY_BALANCE and offers Add top-up inside ErrorSummary.
    const submitBtn = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save order",
    );
    act(() => submitBtn!.click());
    await flushUi();

    expect(view.container.textContent).toContain("Not enough CNY balance.");
    const alertBox = view.container.querySelector('[data-slot="error-summary"]');
    expect(alertBox?.textContent).toContain("Add top-up");

    // Open Add top-up from the alert without losing typed form lines.
    const topupBtn = Array.from(alertBox!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Add top-up"),
    );
    act(() => topupBtn!.click());
    await flushUi();

    setInputValue(document.querySelector<HTMLInputElement>("#cny-topup-usd")!, "300.00");
    setInputValue(document.querySelector<HTMLInputElement>("#cny-topup-cny")!, "2070.00");
    const saveTopupBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save top-up",
    );
    act(() => saveTopupBtn!.click());
    await flushUi(8, 30);

    expect(view.container.textContent).toContain("¥2,170.00");
    expect(
      view.container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!.value,
    ).toBe("261223-123456");

    // Second submit succeeds.
    act(() => submitBtn!.click());
    await flushUi();

    expect(onSaved).toHaveBeenCalledWith(99);
    expect(createdPayloads).toHaveLength(2);
    expect(createdPayloads[1]).toMatchObject({
      platform: "pinduoduo",
      platformOrderNo: "261223-123456",
      items: [{ variantId: 10, productLinkId: 77, quantity: 10, unitPriceCny: "100.00" }],
    });

    view.unmount();
  });

  test("rejects quantity over 9,999, shows variant search error, and prompts before leaving with unsaved changes", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "5000.00", usdValue: "700.00", averageRate: "7.142857" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/variants/search")) {
        return jsonResponse({ status: 500, code: "INTERNAL_ERROR" }, 500);
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const view = renderOrderForm({});
    await flushUi();

    // Variant search failure shows explicit error instead of "No matching variants."
    expect(view.container.textContent).toContain("Could not load variants.");
    expect(view.container.textContent).not.toContain("No matching variants.");

    // Quantity over 9999 fails validation
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!,
      "ORD-BIG",
    );
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-items-0-quantity")!,
      "10000",
    );
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-items-0-unitPriceCny")!,
      "1.00",
    );
    const submitBtn = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save order",
    );
    act(() => submitBtn!.click());
    await flushUi();

    expect(view.container.textContent).toContain("Enter 9,999 or fewer.");

    // Navigating away while dirty opens the Leave without saving? alertdialog
    act(() => {
      void view.router.navigate({ to: "/buying/orders" });
    });
    await flushUi();

    expect(document.body.textContent).toContain("Leave without saving?");
    const stayBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Stay",
    );
    act(() => stayBtn!.click());
    await flushUi();
    view.unmount();
  });

  test("preserves saved product link while links load asynchronously and keeps link when re-picking the same variant", async () => {
    let resolveLinks: ((value: Response) => void) | null = null;
    const linksPromise = new Promise<Response>((resolve) => {
      resolveLinks = resolve;
    });

    const editOrder: ChinaOrderDetail = {
      id: 7,
      platform: "pinduoduo",
      platformOrderNo: "PDD-777",
      status: "ordered",
      orderedOn: "2026-12-20",
      cnyPerUsd: "6.857710",
      subtotalCny: "1000.00",
      chinaShippingCny: "10.00",
      totalCny: "1010.00",
      totalUsd: "147.28",
      note: null,
      editable: true,
      cancellable: true,
      totalIncreaseLocked: false,
      items: [
        {
          id: 1,
          variantId: 10,
          productId: 1,
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          productLinkId: 77,
          productLinkUrl: "https://mobile.yangkeduo.com/goods.html?goods_id=123",
          quantity: 10,
          unitPriceCny: "100.00",
          lineTotalCny: "1000.00",
        },
      ],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    };

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "2000.00", usdValue: "291.64", averageRate: "6.857710" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return linksPromise;
      }
      if (url.includes("/api/v1/staff/variants/search")) {
        return jsonResponse(variantsPage);
      }
      if (url.includes("/api/v1/staff/china-orders/preview") && method === "POST") {
        return jsonResponse({
          subtotalCny: "1000.00",
          chinaShippingCny: "10.00",
          totalCny: "1010.00",
          rate: "6.857710",
          totalUsd: "147.28",
          currentCnyBalance: "2000.00",
          remainingCnyBalance: "2000.00",
          shortfallCny: null,
          hasEnoughBalance: true,
          totalIncreaseLocked: false,
        } satisfies ChinaOrderPreviewResponse);
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const view = renderOrderForm({ order: editOrder });
    await flushUi();

    // Before links resolve, controlled Select still holds "77"
    const linkSelect = view.container.querySelector<HTMLSelectElement>(
      "#china-order-items-0-productLinkId",
    )!;
    expect(linkSelect.value).toBe("77");

    // Resolve links asynchronously; value remains "77"
    resolveLinks!(jsonResponse(productLinks));
    await flushUi();
    expect(linkSelect.value).toBe("77");

    // Click Change -> Cancel restores view; click Change -> pick same variant preserves link "77"
    const changeBtn = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Change",
    );
    act(() => changeBtn!.click());
    await flushUi();

    const cancelChangeBtn = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cancel" && !b.className.includes("lg:inline-flex"),
    );
    expect(cancelChangeBtn).toBeDefined();
    act(() => cancelChangeBtn!.click());
    await flushUi();
    expect(view.container.textContent).toContain("Smallwolf Mouse");

    // Re-open Change and re-pick the same variant
    const changeBtnAgain = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Change",
    );
    act(() => changeBtnAgain!.click());
    await flushUi();
    const sameVariantBtn = Array.from(view.container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Smallwolf Mouse"),
    );
    act(() => sameVariantBtn!.click());
    await flushUi();

    expect(linkSelect.value).toBe("77");
    view.unmount();
  });

  test.each([
    { page: "New", order: undefined },
    { page: "Edit", order: savedOrder },
  ])("pressing Enter in the variant search doesn't save the order on $page", async ({ order }) => {
    const { saves } = stubOrderApi();
    const view = renderOrderForm({ order });
    await flushUi();
    if (order) await clickButton(view.container, "Change");

    const searchInput = view.container.querySelector<HTMLInputElement>(
      "#china-order-items-0-variantId",
    )!;
    setInputValue(searchInput, "white");
    const enterEvent = new KeyboardEvent("keydown", {
      key: "Enter",
      bubbles: true,
      cancelable: true,
    });
    act(() => {
      searchInput.dispatchEvent(enterEvent);
    });
    await flushUi();

    // The browser submits a form on Enter unless the key's default is prevented.
    expect(enterEvent.defaultPrevented).toBe(true);
    expect(saves).toEqual([]);

    view.unmount();
  });

  test("Save waits while a line's variant search is open, until a pick or Cancel", async () => {
    const { saves } = stubOrderApi();
    const view = renderOrderForm({ order: savedOrder });
    await flushUi();

    await clickButton(view.container, "Change");
    await clickButton(view.container, "Save changes");
    expect(saves).toEqual([]);
    expect(view.container.querySelector('[data-slot="error-summary"]')?.textContent).toContain(
      "Line 1: Pick a variant, or press Cancel to keep the old one.",
    );

    // The form's own Cancel is first; the line's is the one next to its search.
    const search = view.container.querySelector("#china-order-items-0-variantId")!;
    await clickButton(search.closest('[data-slot="field"]')!, "Cancel");
    expect(view.container.textContent).toContain("Smallwolf Mouse");
    await clickButton(view.container, "Save changes");
    expect(saves).toEqual(["PATCH"]);

    view.unmount();
  });

  test("offline, the total shows a dash instead of the old amount", async () => {
    stubOrderApi();
    const view = renderOrderForm({ order: savedOrder });
    await flushUi(8, 35);
    expect(view.container.textContent).toContain("Total ¥1,000.00");

    onlineManager.setOnline(false);
    try {
      setInputValue(
        view.container.querySelector<HTMLInputElement>("#china-order-items-0-quantity")!,
        "999",
      );
      await flushUi(8, 35);

      expect(view.container.textContent).toContain("Total —");
      expect(view.container.textContent).toContain("Couldn't update the total.");
      expect(view.container.textContent).not.toContain("Check it matches");
    } finally {
      onlineManager.setOnline(true);
    }
    view.unmount();
  });

  test("the total is dimmed while a new one loads", async () => {
    const { holdPreview } = stubOrderApi();
    const view = renderOrderForm({ order: savedOrder });
    await flushUi(8, 35);
    const total = view.container.querySelector('[data-slot="pinned-actions"] [aria-busy]')!;
    expect(total.getAttribute("aria-busy")).toBe("false");

    const release = holdPreview();
    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-items-0-quantity")!,
      "12",
    );
    await flushUi(8, 35);
    expect(total.getAttribute("aria-busy")).toBe("true");

    release();
    await flushUi();
    expect(total.getAttribute("aria-busy")).toBe("false");
    view.unmount();
  });

  test("a wrong China shipping amount is named as the reason the total isn't complete", async () => {
    stubOrderApi();
    const view = renderOrderForm({ order: savedOrder });
    await flushUi();

    setInputValue(
      view.container.querySelector<HTMLInputElement>("#china-order-chinaShippingCny")!,
      "12,5",
    );
    await flushUi(8, 35);

    expect(view.container.textContent).toContain(
      "Total isn't complete. Check the China shipping amount.",
    );
    expect(view.container.textContent).not.toContain("Check each quantity and price.");
    view.unmount();
  });

  test("shows edit-specific advice on 409 INSUFFICIENT_CNY_BALANCE and keeps Total can't go up notice visible", async () => {
    const lockedOrder: ChinaOrderDetail = {
      id: 8,
      platform: "taobao",
      platformOrderNo: "TB-888",
      status: "ordered",
      orderedOn: "2026-12-20",
      cnyPerUsd: "6.857710",
      subtotalCny: "1000.00",
      chinaShippingCny: null,
      totalCny: "1000.00",
      totalUsd: "145.82",
      note: null,
      editable: true,
      cancellable: true,
      totalIncreaseLocked: true,
      items: [
        {
          id: 1,
          variantId: 10,
          productId: 1,
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          productLinkId: null,
          productLinkUrl: null,
          quantity: 10,
          unitPriceCny: "100.00",
          lineTotalCny: "1000.00",
        },
      ],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    };

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "100.00", usdValue: "14.58", averageRate: "6.857710" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse({ status: 500, code: "INTERNAL_ERROR" }, 500);
      }
      if (url.includes("/api/v1/staff/china-orders/preview") && method === "POST") {
        return jsonResponse({
          subtotalCny: "1000.00",
          chinaShippingCny: "0.00",
          totalCny: "1000.00",
          rate: "6.857710",
          totalUsd: "145.82",
          currentCnyBalance: "100.00",
          remainingCnyBalance: "100.00",
          shortfallCny: null,
          hasEnoughBalance: true,
          totalIncreaseLocked: true,
        } satisfies ChinaOrderPreviewResponse);
      }
      if (url.includes("/api/v1/staff/china-orders/8") && method === "PATCH") {
        return jsonResponse(
          { status: 409, code: "INSUFFICIENT_CNY_BALANCE", detail: "Too low" },
          409,
        );
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const view = renderOrderForm({ order: lockedOrder });
    await flushUi(8, 35);

    // Total can't go up notice stays visible after preview resolves and fits both lock reasons.
    expect(view.container.textContent).toContain("Total can't go up");
    expect(view.container.textContent).toContain(
      "A top-up or another order changed the CNY balance after this order.",
    );

    // Failed product links show explicit error + Try again instead of "No links for this platform".
    expect(view.container.textContent).toContain("Could not load product links.");
    expect(view.container.textContent).not.toContain("No links for this platform");

    // 409 INSUFFICIENT_CNY_BALANCE on Edit advises cancel + top-up + re-enter (not Add top-up).
    const saveBtn = Array.from(view.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save changes",
    );
    act(() => saveBtn!.click());
    await flushUi();

    const alertBox = view.container.querySelector('[data-slot="error-summary"]');
    expect(alertBox?.textContent).toContain("Not enough CNY balance.");
    expect(alertBox?.textContent).toContain(
      "Cancel this order, add a top-up, and enter it again to raise the total.",
    );
    expect(alertBox?.textContent).not.toContain("Add a CNY top-up, then save the order again.");
    expect(alertBox?.textContent).not.toContain("Add top-up");

    view.unmount();
  });

  test("first failed Save shows ErrorSummary immediately, preview failure shows em-dash on Edit, and invalid lines flag incomplete total", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "2000.00", usdValue: "291.64", averageRate: "6.857710" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/variants/search")) {
        return jsonResponse(variantsPage);
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/staff/china-orders/preview")) {
        return jsonResponse({ status: 500, code: "INTERNAL_ERROR" }, 500);
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    // 1. Clicking Save once on an empty new form immediately renders ErrorSummary.
    const newView = renderOrderForm({});
    await flushUi();

    const saveOrderBtn = Array.from(newView.container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save order",
    );
    act(() => saveOrderBtn!.click());
    await flushUi();

    const errorSummary = newView.container.querySelector('[data-slot="error-summary"]');
    expect(errorSummary).not.toBeNull();
    expect(errorSummary?.textContent).toContain("Enter the platform order number.");

    // Typing an invalid price flags the total as incomplete.
    setInputValue(
      newView.container.querySelector<HTMLInputElement>("#china-order-items-0-unitPriceCny")!,
      "abc",
    );
    await flushUi();
    expect(newView.container.textContent).toContain("Total isn't complete");
    newView.unmount();

    // 2. Preview failure on Edit shows "Total —" instead of the old saved total.
    const editOrder: ChinaOrderDetail = {
      id: 9,
      platform: "taobao",
      platformOrderNo: "TB-999",
      status: "ordered",
      orderedOn: "2026-12-20",
      cnyPerUsd: "6.857710",
      subtotalCny: "1000.00",
      chinaShippingCny: null,
      totalCny: "1000.00",
      totalUsd: "145.82",
      note: null,
      editable: true,
      cancellable: true,
      totalIncreaseLocked: false,
      items: [
        {
          id: 1,
          variantId: 10,
          productId: 1,
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          productLinkId: null,
          productLinkUrl: null,
          quantity: 10,
          unitPriceCny: "100.00",
          lineTotalCny: "1000.00",
        },
      ],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    };

    const editView = renderOrderForm({ order: editOrder });
    await flushUi(8, 35);
    expect(editView.container.textContent).toContain("Total —");
    expect(editView.container.textContent).not.toContain("Total ¥1,000.00");
    editView.unmount();
  });

  test("ChinaOrderEditPage waits for a fresh load instead of rendering stale cached data, and leaving during save does not pull back", async () => {
    const staleOrder: ChinaOrderDetail = {
      id: 12,
      platform: "taobao",
      platformOrderNo: "STALE-ORDER-NO",
      status: "ordered",
      orderedOn: "2026-12-20",
      cnyPerUsd: "6.857710",
      subtotalCny: "500.00",
      chinaShippingCny: null,
      totalCny: "500.00",
      totalUsd: "72.91",
      note: null,
      editable: true,
      cancellable: true,
      totalIncreaseLocked: false,
      items: [
        {
          id: 1,
          variantId: 10,
          productId: 1,
          productName: "Smallwolf Mouse",
          variantLabel: "Black",
          productLinkId: null,
          productLinkUrl: null,
          quantity: 5,
          unitPriceCny: "100.00",
          lineTotalCny: "500.00",
        },
      ],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    };
    const freshOrder: ChinaOrderDetail = {
      ...staleOrder,
      platformOrderNo: "FRESH-ORDER-NO",
    };

    let resolveFreshGet: ((res: Response) => void) | null = null;
    let resolveSave: ((res: Response) => void) | null = null;

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/v1/staff/china-orders/12") && method === "GET") {
        return new Promise<Response>((resolve) => {
          resolveFreshGet = resolve;
        });
      }
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "2000.00", usdValue: "291.64", averageRate: "6.857710" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/staff/variants/search")) {
        return jsonResponse(variantsPage);
      }
      if (url.includes("/api/v1/staff/china-orders/preview")) {
        return jsonResponse({
          subtotalCny: "500.00",
          chinaShippingCny: "0.00",
          totalCny: "500.00",
          rate: "6.857710",
          totalUsd: "72.91",
          currentCnyBalance: "2000.00",
          remainingCnyBalance: "2000.00",
          shortfallCny: null,
          hasEnoughBalance: true,
          totalIncreaseLocked: false,
        } satisfies ChinaOrderPreviewResponse);
      }
      if (url.endsWith("/api/v1/staff/china-orders") && method === "POST") {
        return new Promise<Response>((resolve) => {
          resolveSave = resolve;
        });
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // Pre-populate stale order in cache.
    queryClient.setQueryData(["/api/v1/staff/china-orders/12"], staleOrder);

    const rootRoute = createRootRoute();
    const listRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders",
      component: () => <div>Orders list</div>,
    });
    const newRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders/new",
      component: () => <ChinaOrderCreatePage />,
    });
    const detailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders/$id",
      component: () => <div>Order detail</div>,
    });
    const editRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders/$id/edit",
      component: () => <ChinaOrderEditPage orderId={12} />,
    });

    const router = createRouter({
      routeTree: rootRoute.addChildren([listRoute, newRoute, detailRoute, editRoute]),
      history: createMemoryHistory({ initialEntries: ["/buying/orders/12/edit"] }),
    });

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>,
      );
    });
    await flushUi();

    // While the fresh refetch is still pending, stale order form must not render.
    expect(container.querySelector("#china-order-platformOrderNo")).toBeNull();

    // Once fresh load arrives, form populates with fresh data.
    resolveFreshGet!(jsonResponse(freshOrder));
    await flushUi();
    expect(container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")?.value).toBe(
      "FRESH-ORDER-NO",
    );

    // Navigate to New order, start a save, leave before save resolves -> should NOT pull back.
    await act(async () => {
      await router.navigate({ to: "/buying/orders/new" });
    });
    await flushUi();

    const variantBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Smallwolf Mouse"),
    );
    act(() => variantBtn!.click());
    await flushUi();
    setInputValue(
      container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!,
      "INFLIGHT-1",
    );
    setInputValue(
      container.querySelector<HTMLInputElement>("#china-order-items-0-unitPriceCny")!,
      "100.00",
    );
    const saveOrderBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save order",
    );
    act(() => saveOrderBtn!.click());
    await flushUi();

    // Leave the page while save is in flight.
    act(() => {
      void router.navigate({ to: "/buying/orders" });
    });
    await flushUi();
    const leaveBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Leave",
    );
    act(() => leaveBtn!.click());
    await flushUi();
    expect(router.state.location.pathname).toBe("/buying/orders");

    // Save finishes now: must stay on /buying/orders and NOT pull back to /buying/orders/12.
    resolveSave!(jsonResponse(freshOrder, 201));
    await flushUi();
    expect(router.state.location.pathname).toBe("/buying/orders");

    act(() => root.unmount());
    container.remove();
  });
});
