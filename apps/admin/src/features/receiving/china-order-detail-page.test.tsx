import {
  getGetChinaOrderQueryKey,
  type ChinaOrderDetail,
  type ChinaOrderPreviewResponse,
} from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { ChinaOrderDetailPage } from "@/features/receiving/china-order-detail-page";
import { ChinaOrderForm } from "@/features/receiving/china-order-form";
import { ChinaOrderEditPage } from "@/features/receiving/china-order-form-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const editableOrder: ChinaOrderDetail = {
  id: 7,
  platform: "taobao",
  platformOrderNo: "TB-261212-002",
  status: "ordered",
  orderedOn: "2026-12-12",
  cnyPerUsd: "6.857710",
  subtotalCny: "1000.00",
  chinaShippingCny: "15.00",
  totalCny: "1015.00",
  totalUsd: "148.01",
  note: "Shipped in one parcel",
  editable: true,
  cancellable: true,
  totalIncreaseLocked: false,
  items: [
    {
      id: 11,
      variantId: 10,
      productId: 1,
      productName: "Smallwolf Mouse",
      variantLabel: "Black",
      productLinkId: 77,
      productLinkUrl: "https://item.taobao.com/item.htm?id=123",
      quantity: 10,
      unitPriceCny: "100.00",
      lineTotalCny: "1000.00",
    },
  ],
  trackingNumbers: [],
  createdBy: 1,
  createdByName: "Chanthy Admin",
  createdAt: "2026-12-12T08:00:00Z",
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

function renderDetail(
  orderId = 7,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  const rootRoute = createRootRoute();
  const listRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders",
    component: () => <div>List</div>,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id",
    component: () => <ChinaOrderDetailPage orderId={orderId} />,
  });
  const editRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id/edit",
    component: () => <ChinaOrderEditPage orderId={orderId} />,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([listRoute, detailRoute, editRoute]),
    history: createMemoryHistory({ initialEntries: [`/buying/orders/${orderId}`] }),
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
    unmount: () => {
      act(() => root.unmount());
      container.remove();
    },
  };
}

describe("ChinaOrderDetailPage and edit flow", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = "";
  });

  test("renders order cost summary, locked rate, lines, link and Edit action", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse(editableOrder)) as typeof fetch;

    const view = renderDetail(7);
    await flushUi();

    expect(view.container.textContent).toContain("TB-261212-002");
    expect(view.container.textContent).toContain("¥1,015.00");
    expect(view.container.textContent).toContain("$148.01");
    expect(view.container.textContent).toContain("6.857710");
    expect(view.container.textContent).toContain("Smallwolf Mouse");
    expect(view.container.textContent).toContain("Edit order");

    view.unmount();
  });

  test("renders clean Not found state for invalid non-numeric id without calling API", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as typeof fetch;

    const view = renderDetail(Number.NaN);
    await flushUi();

    expect(view.container.textContent).toContain("We can't find that China order.");
    expect(fetchSpy).not.toHaveBeenCalled();

    view.unmount();
  });

  test("hides Edit order and shows Locked when order is not editable", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ ...editableOrder, editable: false }),
    ) as typeof fetch;

    const view = renderDetail(7);
    await flushUi();

    expect(view.container.textContent).not.toContain("Edit order");
    expect(view.container.textContent).toContain("Locked");

    view.unmount();
  });

  test("reads the order again when opened, because another order may have locked its total", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 30_000 } },
    });
    queryClient.setQueryData(getGetChinaOrderQueryKey(7), editableOrder);
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ ...editableOrder, totalIncreaseLocked: true }),
    ) as typeof fetch;

    const view = renderDetail(7, queryClient);
    await flushUi();

    expect(view.container.textContent).toContain("edits can't raise its total");
    view.unmount();
  });

  test("a cancelled order doesn't say when its lines will lock", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        ...editableOrder,
        status: "cancelled",
        editable: false,
        cancellable: false,
      } satisfies ChinaOrderDetail),
    ) as typeof fetch;

    const view = renderDetail();
    await flushUi();

    expect(view.container.textContent).toContain("Smallwolf Mouse");
    expect(view.container.textContent).not.toContain("costed batch");
    view.unmount();
  });

  test("the first Save on an empty tracking number shows what is missing", async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse(editableOrder)) as typeof fetch;
    const view = renderDetail();
    await flushUi();

    const openButton = Array.from(view.container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Add tracking"),
    );
    act(() => openButton!.click());
    await flushUi();
    act(() => document.querySelector<HTMLButtonElement>('form button[type="submit"]')!.click());
    await flushUi();

    expect(document.querySelector('[data-slot="error-summary"] a')?.getAttribute("href")).toBe(
      "#china-tracking-no",
    );
    view.unmount();
  });

  test("ChinaOrderForm in edit mode shows fixed rate copy, disables platform, and PATCHes updated shipping", async () => {
    let patchBody: unknown = null;
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.includes("/api/v1/staff/cny-topups")) {
        return jsonResponse({
          balance: { cnyBalance: "1000.00", usdValue: "145.82", averageRate: "6.857710" },
          items: [],
        });
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse({ items: [] });
      }
      if (url.includes("/api/v1/staff/china-orders/preview") && method === "POST") {
        return jsonResponse({
          subtotalCny: "1000.00",
          chinaShippingCny: "20.00",
          totalCny: "1020.00",
          rate: "6.857710",
          totalUsd: "148.74",
          currentCnyBalance: "1000.00",
          remainingCnyBalance: "995.00",
          shortfallCny: null,
          hasEnoughBalance: true,
          totalIncreaseLocked: false,
        } satisfies ChinaOrderPreviewResponse);
      }
      if (url.includes("/api/v1/staff/china-orders/7") && method === "PATCH") {
        patchBody = JSON.parse(String(init?.body));
        return jsonResponse({ ...editableOrder, chinaShippingCny: "20.00", totalCny: "1020.00" });
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const onSaved = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const rootRoute = createRootRoute();
    const detailRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders/$id",
      component: () => <div>Detail</div>,
    });
    const editRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/buying/orders/$id/edit",
      component: () => (
        <ChinaOrderForm order={editableOrder} onSaved={onSaved} onCancel={() => {}} />
      ),
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([detailRoute, editRoute]),
      history: createMemoryHistory({ initialEntries: ["/buying/orders/7/edit"] }),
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

    expect(container.textContent).toContain("Fixed rate");
    expect(container.textContent).toContain("Check it matches Taobao.");
    expect(container.textContent).not.toContain("Available for this order");
    expect(container.textContent).not.toContain("Locked when you save");

    const shippingInput = container.querySelector<HTMLInputElement>(
      "#china-order-chinaShippingCny",
    )!;
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    descriptor?.set?.call(shippingInput, "20.00");
    shippingInput.dispatchEvent(new Event("input", { bubbles: true }));
    shippingInput.dispatchEvent(new Event("change", { bubbles: true }));

    const saveBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save changes",
    );
    act(() => saveBtn!.click());
    await flushUi();

    expect(onSaved).toHaveBeenCalledWith(7);
    expect(patchBody).toMatchObject({
      platformOrderNo: "TB-261212-002",
      chinaShippingCny: "20.00",
    });

    act(() => root.unmount());
    container.remove();
  });

  test("adds and confirms removing China tracking numbers and does not claim Copied without clipboard", async () => {
    let currentOrder: ChinaOrderDetail = { ...editableOrder, trackingNumbers: [] };
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/v1/staff/china-orders/7") && method === "GET") {
        return jsonResponse(currentOrder);
      }
      if (url.endsWith("/api/v1/staff/china-orders/7/tracking-numbers") && method === "POST") {
        const body = JSON.parse(String(init?.body)) as {
          carrier: string | null;
          trackingNo: string;
        };
        const created = {
          id: 501,
          carrier: body.carrier,
          trackingNo: body.trackingNo,
          createdAt: "2026-12-23T09:00:00Z",
        };
        currentOrder = { ...currentOrder, trackingNumbers: [created] };
        return jsonResponse(created, 201);
      }
      if (
        url.endsWith("/api/v1/staff/china-orders/7/tracking-numbers/501") &&
        method === "DELETE"
      ) {
        currentOrder = { ...currentOrder, trackingNumbers: [] };
        return new Response(null, { status: 204 });
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    // Simulate unavailable clipboard
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", {
      value: undefined,
      configurable: true,
    });

    try {
      const view = renderDetail(7);
      await flushUi();

      expect(view.container.textContent).toContain("No tracking numbers yet");

      const openBtn = Array.from(view.container.querySelectorAll("button")).find((b) =>
        b.textContent?.includes("Add tracking"),
      );
      act(() => openBtn!.click());
      await flushUi();

      const setVal = (el: HTMLInputElement, val: string) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(el, val);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      };
      setVal(document.querySelector<HTMLInputElement>("#china-tracking-no")!, "79166443178815");
      setVal(document.querySelector<HTMLInputElement>("#china-tracking-carrier")!, "ZTO Express");

      const submitBtn = Array.from(document.querySelectorAll('form button[type="submit"]'))[0] as
        | HTMLButtonElement
        | undefined;
      act(() => submitBtn!.click());
      await flushUi();

      expect(view.container.textContent).toContain("79166443178815");
      expect(view.container.textContent).toContain("ZTO Express");

      // Clicking Copy without clipboard must NOT show "Copied" and shows fallback guidance
      const copyBtn = Array.from(view.container.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === "Copy",
      );
      act(() => copyBtn!.click());
      await flushUi();
      expect(copyBtn!.textContent?.trim()).toBe("Copy");
      expect(view.container.textContent).toContain(
        "Couldn't copy automatically. Select the text above and copy it by hand.",
      );

      // Clicking remove opens confirmation alertdialog instead of deleting immediately
      const removeBtn = view.container.querySelector<HTMLButtonElement>(
        'button[aria-label="Remove tracking number 79166443178815"]',
      );
      act(() => removeBtn!.click());
      await flushUi();

      const confirmDialog = document.querySelector('[role="alertdialog"]');
      expect(confirmDialog?.textContent).toContain("Remove tracking number?");
      expect(view.container.textContent).toContain("79166443178815");

      const confirmRemoveBtn = Array.from(confirmDialog!.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === "Remove tracking",
      );
      act(() => confirmRemoveBtn!.click());
      await flushUi();

      expect(view.container.textContent).not.toContain("79166443178815");
      view.unmount();
    } finally {
      Object.defineProperty(navigator, "clipboard", {
        value: originalClipboard,
        configurable: true,
      });
    }
  });

  test("confirms cancelling a China order in an alertdialog stating it cannot be undone", async () => {
    let currentOrder: ChinaOrderDetail = { ...editableOrder };
    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";
      if (url.endsWith("/api/v1/staff/china-orders/7") && method === "GET") {
        return jsonResponse(currentOrder);
      }
      if (url.endsWith("/api/v1/staff/china-orders/7/cancel") && method === "POST") {
        currentOrder = {
          ...currentOrder,
          status: "cancelled",
          editable: false,
          cancellable: false,
        };
        return jsonResponse(currentOrder);
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const view = renderDetail(7);
    await flushUi();

    const openCancelBtn = Array.from(view.container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Cancel order"),
    );
    expect(openCancelBtn).toBeDefined();
    act(() => openCancelBtn!.click());
    await flushUi();

    const alertDialog = document.querySelector('[role="alertdialog"]');
    expect(alertDialog).not.toBeNull();
    expect(alertDialog?.textContent).toContain("¥1,015.00");
    expect(alertDialog?.textContent).toContain("This can't be undone.");

    const confirmBtn = Array.from(alertDialog!.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Cancel order",
    );
    act(() => confirmBtn!.click());
    await flushUi();

    expect(view.container.textContent).toContain("Cancelled");
    expect(view.container.textContent).toContain("Locked");
    expect(view.container.textContent).not.toContain("Edit order");

    view.unmount();
  });
});
