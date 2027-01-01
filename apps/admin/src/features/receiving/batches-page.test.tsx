import type { BatchPageResponse, Forwarder } from "@solid-tech/api-client";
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
import { batchStatusTone, formatBatchStatus } from "@/features/receiving/batch-labels";
import { BatchesPage } from "@/features/receiving/batches-page";
import { StaffSessionContext } from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const forwarders: Forwarder[] = [
  { id: 1, name: "LODA", feeBasis: "weight", isActive: true, note: null },
  { id: 2, name: "CTT", feeBasis: "volume", isActive: true, note: null },
];

const batchesPage: BatchPageResponse = {
  items: [
    {
      id: 1,
      batchCode: "B-261221-01",
      forwarderId: 1,
      forwarderName: "LODA",
      feeBasis: "weight",
      forwarderTracking: "LD-8899",
      status: "collecting",
      feeUsd: null,
      totalWeightKg: "4.250",
      sentOn: null,
      arrivedOn: null,
      parcelCount: 2,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-21T08:00:00Z",
    },
    {
      id: 2,
      batchCode: "B-261219-01",
      forwarderId: 2,
      forwarderName: "CTT",
      feeBasis: "volume",
      forwarderTracking: null,
      status: "receiving",
      feeUsd: null,
      totalWeightKg: null,
      sentOn: "2026-12-19",
      arrivedOn: "2026-12-21",
      parcelCount: 5,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-19T08:00:00Z",
    },
  ],
  page: 0,
  size: 20,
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

async function renderBatches(options?: { failForwarders?: boolean; holdCreate?: boolean }) {
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];
  let resolveCreate: ((res: Response) => void) | undefined;
  let shouldFailForwarders = options?.failForwarders ?? false;
  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const body = rawBody ? JSON.parse(rawBody) : undefined;
    calls.push({ method, url, body });

    if (url.includes("/api/v1/staff/batches") && method === "GET") return json(batchesPage);
    if (url.includes("/api/v1/staff/forwarders") && method === "GET") {
      if (shouldFailForwarders) {
        return new Response(
          JSON.stringify({
            type: "about:blank",
            title: "Internal error",
            status: 500,
            code: "INTERNAL_ERROR",
          }),
          { status: 500, headers: { "Content-Type": "application/problem+json" } },
        );
      }
      return json(forwarders);
    }
    if (url.endsWith("/api/v1/staff/batches") && method === "POST") {
      if (options?.holdCreate) {
        return new Promise<Response>((resolve) => {
          resolveCreate = resolve;
        });
      }
      return json(
        {
          ...batchesPage.items[0],
          id: 99,
          batchCode: "B-261222-01",
          forwarderId: body.forwarderId,
          forwarderName: body.forwarderId === 2 ? "CTT" : "LODA",
          feeBasis: body.feeBasis ?? "weight",
          editable: true,
          parcels: [],
        },
        201,
      );
    }
    return json({ status: 404, code: "NOT_FOUND" }, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const ordersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/orders",
    component: () => <div>Orders</div>,
  });
  const topupsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/top-ups",
    component: () => <div>Top-ups</div>,
  });
  const forwardersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/forwarders",
    component: () => <div>Forwarders</div>,
  });
  const batchesRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/batches",
    component: () => <BatchesPage page={0} size={20} />,
  });
  const batchDetailRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/batches/$batchId",
    component: () => <div>Batch detail route</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([
      ordersRoute,
      topupsRoute,
      forwardersRoute,
      batchesRoute,
      batchDetailRoute,
    ]),
    history: createMemoryHistory({ initialEntries: ["/buying/batches"] }),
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
    queryClient,
    setFailForwarders: (fail: boolean) => {
      shouldFailForwarders = fail;
    },
    getResolveCreate: () => resolveCreate,
    unmount: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("BatchesPage", () => {
  test("maps batch statuses to DESIGN.md tones and labels", () => {
    expect(formatBatchStatus("collecting")).toBe("Collecting");
    expect(batchStatusTone("collecting")).toBe("neutral");
    expect(formatBatchStatus("sent")).toBe("Sent");
    expect(batchStatusTone("sent")).toBe("brand");
    expect(formatBatchStatus("receiving")).toBe("Needs costs");
    expect(batchStatusTone("receiving")).toBe("warning");
    expect(formatBatchStatus("costed")).toBe("Costed");
    expect(batchStatusTone("costed")).toBe("success");
  });

  test("renders batches list with status badges, plural footer, and link to manage forwarders", async () => {
    const { container, unmount } = await renderBatches();
    expect(container.textContent).toContain("B-261221-01");
    expect(container.textContent).toContain("Collecting");
    expect(container.textContent).toContain("Needs costs");
    expect(container.textContent).toContain("2 batches");
    expect(container.textContent).not.toContain("2 batchs");
    expect(container.textContent).toContain("Manage forwarders");
    await unmount();
  });

  test("New batch starts unselected, requires picking a forwarder chip, updates fee basis, and creates batch", async () => {
    const { container, calls, unmount } = await renderBatches();
    const newBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("New batch"),
    );
    await act(async () => newBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "LODA",
        ),
      ),
    );

    // Submitting before picking any forwarder shows "Pick a forwarder."
    const submit = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => submit.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Pick a forwarder.",
        ),
      ),
    );
    expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/batches"))).toBe(false);

    // Clicking the "Pick a forwarder." error summary link focuses the first forwarder chip
    const firstChip = document.querySelector<HTMLButtonElement>("#batch-forwarder");
    expect(firstChip?.tagName).toBe("BUTTON");
    expect(firstChip?.getAttribute("data-slot")).toBe("chip");
    const summaryLink = document.querySelector<HTMLAnchorElement>('a[href="#batch-forwarder"]')!;
    await act(async () => summaryLink.click());
    expect(document.activeElement).toBe(firstChip);

    // Pick CTT chip -> fills volume -> submits
    const cttChip = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[aria-labelledby="create-batch-forwarder-label"] [data-slot="chip"]',
      ),
    ].find((chip) => chip.textContent?.trim() === "CTT")!;
    await act(async () => cttChip.click());
    await act(async () => submit.click());

    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/batches"))).toBe(true),
      ),
    );
    const createdCall = calls.find((c) => c.method === "POST" && c.url.endsWith("/batches"));
    expect(createdCall?.body).toMatchObject({ forwarderId: 2, feeBasis: "volume" });
    await unmount();
  });

  test("shows LoadError when forwarders fail to load in BatchesPage and CreateBatchSheet", async () => {
    const { container, unmount } = await renderBatches({ failForwarders: true });
    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("Something went wrong")),
    );

    const newBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("New batch"),
    );
    await act(async () => newBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Something went wrong",
        ),
      ),
    );
    expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).not.toContain(
      "Add forwarder first",
    );
    await unmount();
  });

  test("keeps New batch sheet open while saving", async () => {
    const { container, getResolveCreate, unmount } = await renderBatches({ holdCreate: true });
    const newBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("New batch"),
    );
    await act(async () => newBtn?.click());
    await act(() =>
      vi.waitFor(() => expect(document.querySelector("#batch-forwarder")).not.toBeNull()),
    );

    const lodaChip = [
      ...document.querySelectorAll<HTMLButtonElement>(
        '[aria-labelledby="create-batch-forwarder-label"] [data-slot="chip"]',
      ),
    ].find((chip) => chip.textContent?.trim() === "LODA")!;
    await act(async () => lodaChip.click());

    const submit = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => submit.click());
    await act(() => vi.waitFor(() => expect(submit.textContent?.trim()).toBe("Creating…")));

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    await act(async () => {
      getResolveCreate()?.(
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

  test("keeps typed values in New batch when a background forwarder reload fails", async () => {
    const { container, queryClient, setFailForwarders, unmount } = await renderBatches();
    const newBtn = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("New batch"),
    );
    await act(async () => newBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "LODA",
        ),
      ),
    );

    const trackingInput = document.querySelector<HTMLInputElement>("#batch-tracking")!;
    await act(async () => setInputValue(trackingInput, "LD-TYPED-42"));
    expect(trackingInput.value).toBe("LD-TYPED-42");

    // Simulate a background reload of forwarders failing
    setFailForwarders(true);
    await act(async () => {
      await queryClient.refetchQueries({ queryKey: ["/api/v1/staff/forwarders"] });
    });

    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "What you see may be out of date.",
        ),
      ),
    );
    const trackingAfterReload = document.querySelector<HTMLInputElement>("#batch-tracking");
    expect(trackingAfterReload).not.toBeNull();
    expect(trackingAfterReload?.value).toBe("LD-TYPED-42");
    await unmount();
  });
});
