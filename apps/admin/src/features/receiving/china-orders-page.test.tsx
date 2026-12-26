import type { ChinaOrderPageResponse } from "@solid-tech/api-client";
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
import { chinaOrderStatusTone } from "@/features/receiving/china-order-labels";
import { ChinaOrdersPage } from "@/features/receiving/china-orders-page";
import { StaffSessionContext } from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const populatedOrders: ChinaOrderPageResponse = {
  balance: {
    cnyBalance: "2350.00",
    usdValue: "342.68",
    averageRate: "6.857710",
  },
  items: [
    {
      id: 2,
      platform: "taobao",
      platformOrderNo: "TB-261212-002",
      status: "ordered",
      orderedOn: "2026-12-12",
      cnyPerUsd: "6.857710",
      subtotalCny: "1000.00",
      chinaShippingCny: null,
      totalCny: "1000.00",
      totalUsd: "145.82",
      itemCount: 1,
      totalQuantity: 10,
      trackingCount: 1,
      items: [{ productName: "Smallwolf Mouse", variantLabel: "Black", quantity: 10 }],
      trackingNumbers: [{ carrier: "ZTO Express", trackingNo: "79166443178815" }],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-12T08:00:00Z",
    },
    {
      id: 1,
      platform: "pinduoduo",
      platformOrderNo: "261210-1000001",
      status: "cancelled",
      orderedOn: "2026-12-10",
      cnyPerUsd: "6.560000",
      subtotalCny: "3000.00",
      chinaShippingCny: "15.00",
      totalCny: "3015.00",
      totalUsd: "459.60",
      itemCount: 2,
      totalQuantity: 100,
      trackingCount: 0,
      items: [
        { productName: "Baseus Charger", variantLabel: "White", quantity: 60 },
        { productName: "Ugreen Cable", variantLabel: "1m", quantity: 40 },
      ],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-10T08:00:00Z",
    },
  ],
  page: 0,
  size: 20,
  totalItems: 2,
  totalPages: 1,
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

function renderOrdersPage(props: { page?: number; q?: string } = {}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute();
  const ordersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders",
    component: () => <ChinaOrdersPage q={props.q} page={props.page ?? 0} size={20} />,
  });
  const newOrderRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/new",
    component: () => <div>New order route</div>,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id",
    component: () => <div>Detail route</div>,
  });
  const topupsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/top-ups",
    component: () => <div>Top-ups route</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([ordersRoute, newOrderRoute, detailRoute, topupsRoute]),
    history: createMemoryHistory({ initialEntries: ["/buying/orders"] }),
  });

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <StaffSessionContext.Provider
          value={{
            id: 1,
            fullName: "Chanthy Admin",
            username: "chanthy",
            role: "admin",
            mustChangePassword: false,
          }}
        >
          <RouterProvider router={router} />
        </StaffSessionContext.Provider>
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

describe("ChinaOrdersPage", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = "";
  });

  test("renders live CNY balance summary, products, tracking numbers, and danger Cancelled badge", async () => {
    expect(chinaOrderStatusTone("cancelled")).toBe("danger");
    globalThis.fetch = vi.fn(async () => jsonResponse(populatedOrders)) as typeof fetch;

    const view = renderOrdersPage();
    await flushUi();

    expect(view.container.textContent).toContain("China orders");
    expect(view.container.textContent).toContain("CNY top-ups");
    expect(view.container.textContent).toContain("¥2,350.00");
    expect(view.container.textContent).toContain("$342.68");
    expect(view.container.textContent).toContain("6.857710");
    expect(view.container.textContent).toContain("TB-261212-002");
    expect(view.container.textContent).toContain("Smallwolf Mouse (Black) × 10");
    expect(view.container.textContent).toContain("ZTO Express · 79166443178815");
    expect(view.container.textContent).toContain("¥1,000.00");
    expect(view.container.textContent).toContain("$145.82");
    expect(view.container.textContent).toContain("261210-1000001");
    expect(view.container.textContent).toContain("Cancelled");
    expect(view.container.querySelector('input[type="search"]')).not.toBeNull();

    view.unmount();
  });

  test("renders empty state with New order action when no orders exist", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        balance: { cnyBalance: "0.00", usdValue: "0.00", averageRate: null },
        items: [],
        page: 0,
        size: 20,
        totalItems: 0,
        totalPages: 0,
      } satisfies ChinaOrderPageResponse),
    ) as typeof fetch;

    const view = renderOrdersPage();
    await flushUi();

    expect(view.container.textContent).toContain("No China orders yet");
    expect(view.container.textContent).toContain("New order");

    view.unmount();
  });

  test("renders Nothing on this page with Go to first page button when page is out of range", async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({
        balance: populatedOrders.balance,
        items: [],
        page: 3,
        size: 20,
        totalItems: 2,
        totalPages: 1,
      } satisfies ChinaOrderPageResponse),
    ) as typeof fetch;

    const view = renderOrdersPage({ page: 3 });
    await flushUi();

    expect(view.container.textContent).toContain("Nothing on this page");
    expect(view.container.textContent).toContain("Go to first page");
    expect(view.container.textContent).not.toContain("No China orders yet");

    view.unmount();
  });
});
