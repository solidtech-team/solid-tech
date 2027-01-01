import {
  type BatchDetail,
  type ChinaOrderPageResponse,
  getGetBatchQueryKey,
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
  Reflect.set(HTMLInputElement.prototype, "value", value, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function renderBatchDetail(
  initial: BatchDetail = collectingBatch,
  options?: { ordersPage?: ChinaOrderPageResponse; holdAddParcel?: boolean },
) {
  let batch = structuredClone(initial);
  let resolveAddParcel: ((res: Response) => void) | undefined;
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
    if (url.endsWith("/api/v1/staff/batches/1") && method === "PUT") {
      batch = {
        ...batch,
        feeBasis: body.feeBasis ?? batch.feeBasis,
        forwarderTracking: body.forwarderTracking ?? null,
        totalWeightKg: body.totalWeightKg ?? null,
        sentOn: body.sentOn ?? batch.sentOn,
        note: body.note ?? null,
      };
      return json(batch);
    }
    if (url.includes("/api/v1/staff/china-orders") && method === "GET") {
      const page = options?.ordersPage ?? orderedOrders;
      const parsedUrl = new URL(url, "http://localhost");
      const q = parsedUrl.searchParams.get("q")?.toLowerCase();
      if (q) {
        const filtered = page.items.filter((item) =>
          item.platformOrderNo.toLowerCase().includes(q),
        );
        return json({ ...page, items: filtered, totalItems: filtered.length });
      }
      return json(page);
    }
    if (url.endsWith("/api/v1/staff/batches/1/parcels") && method === "POST") {
      if (options?.holdAddParcel) {
        return new Promise<Response>((resolve) => {
          resolveAddParcel = resolve;
        });
      }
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
      batch = { ...batch, status: "sent", sentOn: body.sentOn };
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
  return {
    container,
    calls,
    // Another admin saves changes, then this page reloads the batch.
    changeElsewhere: async (changes: Partial<BatchDetail>) => {
      batch = { ...batch, ...changes };
      await act(async () => {
        await queryClient.refetchQueries({ queryKey: getGetBatchQueryKey(1) });
        // TanStack Query tells the page about new data on the next tick.
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
    getResolveAddParcel: () => resolveAddParcel,
    unmount: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("BatchDetailPage", () => {
  test("edits parcel weight inline (moving focus) and confirms before removing a parcel", async () => {
    const { container, calls, unmount } = await renderBatchDetail();

    const editBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit weight for PDD-101"]',
    );
    await act(async () => editBtn?.click());

    const weightInput = container.querySelector<HTMLInputElement>(
      'input[aria-label="Weight in kg for PDD-101"]',
    )!;
    expect(document.activeElement).toBe(weightInput);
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

    // Confirmation dialog opens; DELETE has not fired yet.
    const alertDialog = await vi.waitFor(() => {
      const el = document.querySelector('[role="alertdialog"]');
      expect(el?.textContent).toContain("Remove parcel from batch?");
      return el!;
    });
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);

    const confirmRemove = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Remove parcel",
    );
    await act(async () => confirmRemove?.click());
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

  test("doesn't ask for China orders on an empty batch that is costed", async () => {
    const { container, unmount } = await renderBatchDetail({
      ...collectingBatch,
      status: "costed",
      feeUsd: "12.50",
      sentOn: "2026-12-21",
      arrivedOn: "2026-12-23",
      editable: false,
      parcels: [],
    });
    expect(container.textContent).toContain("No China orders");
    expect(container.textContent).not.toContain("Add ordered China orders");
    await unmount();
  });

  test("AddParcelSheet clears selection when search changes, warns when >50 orders exist, and stays open while saving", async () => {
    const { container, getResolveAddParcel, unmount } = await renderBatchDetail(collectingBatch, {
      ordersPage: { ...orderedOrders, totalItems: 65 },
      holdAddParcel: true,
    });

    const addParcelBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Add parcel"),
    );
    await act(async () => addParcelBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="listbox"]')?.textContent).toContain("TB-102"),
      ),
    );

    // Notice when more orders exist than shown
    expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
      "Showing 2 of 65. Search to find the rest.",
    );

    // Pick TB-102 -> Add parcel enabled
    const optionB = [...document.querySelectorAll<HTMLButtonElement>('[role="option"]')][1];
    await act(async () => optionB.click());
    const submitAdd = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    expect(submitAdd.disabled).toBe(false);

    // Search changes -> picked order is cleared and Add parcel is disabled
    const searchInput = document.querySelector<HTMLInputElement>(
      'input[aria-label="Search ordered China orders"]',
    )!;
    await act(async () => {
      setInputValue(searchInput, "PDD");
      searchInput.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await act(() => vi.waitFor(() => expect(submitAdd.disabled).toBe(true)));

    // Search back for TB-102, pick it, submit -> stays open on Escape while saving
    await act(async () => {
      setInputValue(searchInput, "TB-102");
      searchInput.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="listbox"]')?.textContent).toContain("TB-102"),
      ),
    );
    const filteredOption = document.querySelector<HTMLButtonElement>('[role="option"]')!;
    await act(async () => filteredOption.click());
    await act(async () => submitAdd.click());
    await act(() => vi.waitFor(() => expect(submitAdd.textContent?.trim()).toBe("Adding…")));
    expect(filteredOption.disabled).toBe(true);

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    await act(async () => {
      getResolveAddParcel()?.(
        new Response(
          JSON.stringify({
            type: "about:blank",
            title: "Internal error",
            status: 500,
            code: "INTERNAL_ERROR",
          }),
          { status: 500, headers: { "Content-Type": "application/problem+json" } },
        ),
      );
    });
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Something went wrong",
        ),
      ),
    );
    await unmount();
  });

  test("allows sending an empty batch with warning and editing Sent date while sent", async () => {
    const emptyBatch: BatchDetail = { ...collectingBatch, parcels: [] };
    const { container, calls, unmount } = await renderBatchDetail(emptyBatch);

    const markSentBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Mark sent",
    )!;
    expect(markSentBtn.disabled).toBe(false);

    await act(async () => markSentBtn.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
          "This batch has no China orders in it.",
        ),
      ),
    );

    const sendDateInput = document.querySelector<HTMLInputElement>("#send-batch-date")!;
    expect(sendDateInput.max).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await act(async () => setInputValue(sendDateInput, "2026-12-20"));

    const confirmSend = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => confirmSend.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/send"))).toBe(true),
      ),
    );

    // Once sent, "Sent date" appears in Batch details and can be corrected
    const editSentInput = await vi.waitFor(() => {
      const input = container.querySelector<HTMLInputElement>("#edit-batch-sent-on");
      expect(input).not.toBeNull();
      return input!;
    });
    await act(async () => setInputValue(editSentInput, "2026-12-19"));

    const saveDetailsBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Save details",
    )!;
    await act(async () => saveDetailsBtn.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/batches/1"))).toBe(true),
      ),
    );
    expect(
      calls.find((c) => c.method === "PUT" && c.url.endsWith("/batches/1"))?.body,
    ).toMatchObject({ sentOn: "2026-12-19" });
    await unmount();
  });

  test("marking a batch sent keeps unsaved batch details and fills in the sent date", async () => {
    const { container, calls, unmount } = await renderBatchDetail({
      ...collectingBatch,
      forwarderTracking: null,
      totalWeightKg: null,
    });

    const trackingInput = container.querySelector<HTMLInputElement>("#edit-batch-tracking")!;
    const weightInput = container.querySelector<HTMLInputElement>("#edit-batch-total-weight")!;
    await act(async () => {
      setInputValue(trackingInput, "LD-UNSAVED-99");
      setInputValue(weightInput, "6.500");
    });
    expect(trackingInput.value).toBe("LD-UNSAVED-99");
    expect(weightInput.value).toBe("6.500");

    // Mark sent without saving details first
    const markSentBtn = [...container.querySelectorAll("button")].find(
      (btn) => btn.textContent?.trim() === "Mark sent",
    )!;
    await act(async () => markSentBtn.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
          "Mark B-261221-01 as sent?",
        ),
      ),
    );
    const sendDateInput = document.querySelector<HTMLInputElement>("#send-batch-date")!;
    await act(async () => setInputValue(sendDateInput, "2026-12-20"));

    const confirmSend = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => confirmSend.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/send"))).toBe(true),
      ),
    );

    const editSentInput = await vi.waitFor(() => {
      const input = container.querySelector<HTMLInputElement>("#edit-batch-sent-on");
      expect(input).not.toBeNull();
      return input!;
    });
    expect(editSentInput.value).toBe("2026-12-20");
    expect(trackingInput.value).toBe("LD-UNSAVED-99");
    expect(weightInput.value).toBe("6.500");

    // Saving details afterward makes "Save details" inactive again.
    const saveDetailsBtn = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Save details",
    )!;
    expect(saveDetailsBtn.disabled).toBe(false);
    await act(async () => saveDetailsBtn.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/batches/1"))).toBe(true),
      ),
    );
    await act(() => vi.waitFor(() => expect(saveDetailsBtn.disabled).toBe(true)));
    await unmount();
  });

  test("shows the new sent date when another admin changes it with other details", async () => {
    const { container, changeElsewhere, unmount } = await renderBatchDetail({
      ...collectingBatch,
      status: "sent",
      sentOn: "2026-12-20",
    });
    const sentInput = container.querySelector<HTMLInputElement>("#edit-batch-sent-on")!;
    const trackingInput = container.querySelector<HTMLInputElement>("#edit-batch-tracking")!;
    expect(sentInput.value).toBe("2026-12-20");

    await changeElsewhere({ sentOn: "2026-12-18", forwarderTracking: "LD-002" });

    expect(trackingInput.value).toBe("LD-002");
    expect(sentInput.value).toBe("2026-12-18");
    await unmount();
  });

  test("keeps an unsaved sent date, still saveable, when another detail changes", async () => {
    const { container, calls, changeElsewhere, unmount } = await renderBatchDetail({
      ...collectingBatch,
      status: "sent",
      sentOn: "2026-12-20",
    });
    const sentInput = container.querySelector<HTMLInputElement>("#edit-batch-sent-on")!;
    const trackingInput = container.querySelector<HTMLInputElement>("#edit-batch-tracking")!;
    await act(async () => setInputValue(sentInput, "2026-12-19"));

    await changeElsewhere({ forwarderTracking: "LD-002" });

    expect(trackingInput.value).toBe("LD-002");
    expect(sentInput.value).toBe("2026-12-19");
    const saveDetailsBtn = [...container.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Save details",
    )!;
    expect(saveDetailsBtn.disabled).toBe(false);

    await act(async () => saveDetailsBtn.click());
    await act(() => vi.waitFor(() => expect(saveDetailsBtn.disabled).toBe(true)));
    expect(
      calls.find((c) => c.method === "PUT" && c.url.endsWith("/batches/1"))?.body,
    ).toMatchObject({ sentOn: "2026-12-19", forwarderTracking: "LD-002" });
    await unmount();
  });
});
