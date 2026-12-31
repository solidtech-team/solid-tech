import type { BatchDetail, ChinaOrderPageResponse } from "@solid-tech/api-client";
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
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { BatchDetailPage } from "@/features/receiving/batch-detail-page";
import { StaffSessionContext } from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const collectingBatch: BatchDetail = {
  id: 1,
  batchCode: "B-261221-01",
  forwarderId: 1,
  forwarderName: "LODA",
  feeBasis: "weight",
  forwarderTracking: "LD-001",
  status: "collecting",
  feeUsd: null,
  totalWeightKg: "4.250",
  sentOn: null,
  arrivedOn: null,
  costedBy: null,
  costedByName: null,
  costedAt: null,
  note: "First batch",
  editable: true,
  canSend: true,
  parcels: [
    {
      id: 10,
      batchId: 1,
      chinaOrderId: 101,
      platform: "pinduoduo",
      platformOrderNo: "PDD-101",
      orderedOn: "2026-12-20",
      chinaOrderStatus: "ordered",
      itemCount: 1,
      totalQuantity: 10,
      totalCny: "300.00",
      totalUsd: "45.73",
      itemsSummary: [{ productName: "Smallwolf Mouse", variantLabel: "Black", quantity: 10 }],
      trackingNumbers: [{ carrier: "ZTO", trackingNo: "ZTO101" }],
      weightKg: "1.500",
      feeShareUsd: null,
    },
  ],
  createdBy: 1,
  createdByName: "Chanthy Admin",
  createdAt: "2026-12-21T08:00:00Z",
};

const orderedOrders: ChinaOrderPageResponse = {
  balance: { cnyBalance: "1000.00", usdValue: "150.00", averageRate: "6.666667" },
  items: [
    {
      id: 101,
      platform: "pinduoduo",
      platformOrderNo: "PDD-101",
      status: "ordered",
      orderedOn: "2026-12-20",
      cnyPerUsd: "6.560000",
      subtotalCny: "300.00",
      chinaShippingCny: null,
      totalCny: "300.00",
      totalUsd: "45.73",
      itemCount: 1,
      totalQuantity: 10,
      trackingCount: 1,
      items: [{ productName: "Smallwolf Mouse", variantLabel: "Black", quantity: 10 }],
      trackingNumbers: [{ carrier: "ZTO", trackingNo: "ZTO101" }],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    },
    {
      id: 102,
      platform: "taobao",
      platformOrderNo: "TB-102",
      status: "ordered",
      orderedOn: "2026-12-21",
      cnyPerUsd: "6.560000",
      subtotalCny: "500.00",
      chinaShippingCny: null,
      totalCny: "500.00",
      totalUsd: "76.22",
      itemCount: 1,
      totalQuantity: 5,
      trackingCount: 0,
      items: [{ productName: "Aula F75", variantLabel: "Ice Blue", quantity: 5 }],
      trackingNumbers: [],
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-21T08:00:00Z",
    },
  ],
  page: 0,
  size: 50,
  totalItems: 2,
  totalPages: 1,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function renderBatchDetail(initial: BatchDetail = collectingBatch) {
  let batch = structuredClone(initial);
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];

  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const body = rawBody ? JSON.parse(rawBody) : undefined;
    calls.push({ method, url, body });

    if (url.endsWith("/api/v1/staff/batches/1") && method === "GET") return json(batch);
    if (url.includes("/api/v1/staff/china-orders") && method === "GET") return json(orderedOrders);
    if (url.endsWith("/api/v1/staff/batches/1/parcels") && method === "POST") {
      const added = {
        id: 11,
        batchId: 1,
        chinaOrderId: body.chinaOrderId,
        platform: "taobao" as const,
        platformOrderNo: "TB-102",
        orderedOn: "2026-12-21",
        chinaOrderStatus: "ordered" as const,
        itemCount: 1,
        totalQuantity: 5,
        totalCny: "500.00",
        totalUsd: "76.22",
        itemsSummary: [{ productName: "Aula F75", variantLabel: "Ice Blue", quantity: 5 }],
        trackingNumbers: [],
        weightKg: body.weightKg ?? null,
        feeShareUsd: null,
      };
      batch = { ...batch, parcels: [...batch.parcels, added] };
      return json(added, 201);
    }
    if (url.endsWith("/api/v1/staff/batches/1/parcels/10") && method === "PUT") {
      batch = {
        ...batch,
        parcels: batch.parcels.map((p) => (p.id === 10 ? { ...p, weightKg: body.weightKg } : p)),
      };
      return json(batch.parcels.find((p) => p.id === 10));
    }
    if (url.endsWith("/api/v1/staff/batches/1/parcels/10") && method === "DELETE") {
      batch = { ...batch, parcels: batch.parcels.filter((p) => p.id !== 10) };
      return new Response(null, { status: 204 });
    }
    if (url.endsWith("/api/v1/staff/batches/1/send") && method === "POST") {
      batch = { ...batch, status: "sent", sentOn: body.sentOn, canSend: false };
      return json(batch);
    }
    return json({ status: 404, code: "NOT_FOUND" }, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const batchesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/batches",
    component: () => <div>Batches list</div>,
  });
  const detailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/batches/$batchId",
    component: () => <BatchDetailPage batchId={1} />,
  });
  const orderDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders/$id",
    component: () => <div>Order detail</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([batchesRoute, detailRoute, orderDetailRoute]),
    history: createMemoryHistory({ initialEntries: ["/buying/batches/1"] }),
  });
  await router.load();

  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () => {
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
  await act(() => vi.waitFor(() => expect(container.textContent).toContain("B-261221-01")));
  return { container, calls, unmount: () => act(async () => root.unmount()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("BatchDetailPage", () => {
  test("edits parcel weight inline and removes a parcel", async () => {
    const { container, calls, unmount } = await renderBatchDetail();

    const editBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit weight for PDD-101"]',
    );
    await act(async () => editBtn?.click());

    const weightInput = container.querySelector<HTMLInputElement>(
      'input[aria-label="Weight in kg for PDD-101"]',
    )!;
    await act(async () => setInputValue(weightInput, "2.350"));

    const saveBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Save weight for PDD-101"]',
    );
    await act(async () => saveBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/parcels/10"))).toBe(true),
      ),
    );
    expect(calls.find((c) => c.method === "PUT" && c.url.endsWith("/parcels/10"))?.body).toEqual({
      weightKg: "2.350",
    });

    const removeBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove PDD-101 from batch"]',
    );
    await act(async () => removeBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "DELETE" && c.url.endsWith("/parcels/10"))).toBe(
          true,
        ),
      ),
    );
    await unmount();
  });

  test("adds an ordered China order via AddParcelSheet and marks batch sent", async () => {
    const { container, calls, unmount } = await renderBatchDetail();

    const addParcelBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Add parcel"),
    );
    await act(async () => addParcelBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="listbox"]')?.textContent).toContain("TB-102"),
      ),
    );

    const options = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')];
    expect(options[0].disabled).toBe(true);
    expect(options[0].textContent).toContain("In this batch");
    expect(options[1].disabled).toBe(false);

    await act(async () => options[1].click());
    const weightInput = document.querySelector<HTMLInputElement>("#add-parcel-weight")!;
    await act(async () => setInputValue(weightInput, "3.100"));

    const confirmAdd = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((btn) => btn.textContent?.trim() === "Add parcel");
    await act(async () => confirmAdd?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/parcels"))).toBe(true),
      ),
    );
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/parcels"))?.body).toEqual({
      chinaOrderId: 102,
      weightKg: "3.100",
    });

    // Mark sent via dialog
    const markSentBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Mark sent",
    );
    await act(async () => markSentBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
          "Mark B-261221-01 as sent?",
        ),
      ),
    );
    const sendDateInput = document.querySelector<HTMLInputElement>("#send-batch-date")!;
    await act(async () => setInputValue(sendDateInput, "2026-12-22"));

    const confirmSend = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((btn) => btn.textContent?.trim() === "Mark sent");
    await act(async () => confirmSend?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/send"))).toBe(true),
      ),
    );
    expect(calls.find((c) => c.method === "POST" && c.url.endsWith("/send"))?.body).toEqual({
      sentOn: "2026-12-22",
    });
    await unmount();
  });

  test("locks controls when batch is costed", async () => {
    const { container, unmount } = await renderBatchDetail({
      ...collectingBatch,
      status: "costed",
      feeUsd: "12.50",
      sentOn: "2026-12-21",
      arrivedOn: "2026-12-23",
      editable: false,
      canSend: false,
    });
    expect(container.textContent).toContain("Costed");
    expect(container.textContent).toContain("Locked");
    expect(
      [...container.querySelectorAll("button")].some((btn) =>
        btn.textContent?.includes("Add parcel"),
      ),
    ).toBe(false);
    expect(
      [...container.querySelectorAll("button")].some((btn) =>
        btn.textContent?.includes("Mark sent"),
      ),
    ).toBe(false);
    await unmount();
  });
});
