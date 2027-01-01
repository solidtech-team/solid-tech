import type { DeliveryMethod, StaffAccount } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const admin: StaffAccount = {
  id: 1,
  fullName: "Chanthy Admin",
  username: "chanthy",
  role: "admin",
  isActive: true,
  mustChangePassword: false,
  createdAt: "2026-12-01T02:00:00Z",
};

const initialMethods: DeliveryMethod[] = [
  {
    id: 1,
    code: "PICKUP",
    name: "Pickup",
    zone: "pickup",
    defaultFee: "0.00",
    defaultCost: "0.00",
    costPaidBy: "shop",
    allowsPayOnDelivery: false,
    transitDays: null,
    sameDayCutoff: null,
    isActive: true,
  },
  {
    id: 2,
    code: "HOU",
    name: "HOU",
    zone: "phnom_penh",
    defaultFee: "1.50",
    defaultCost: "1.50",
    costPaidBy: "shop",
    allowsPayOnDelivery: false,
    transitDays: 1,
    sameDayCutoff: "12:00",
    isActive: true,
  },
  {
    id: 3,
    code: "VET",
    name: "VET",
    zone: "province",
    defaultFee: "2.00",
    defaultCost: "2.00",
    costPaidBy: "shop",
    allowsPayOnDelivery: false,
    transitDays: 1,
    sameDayCutoff: null,
    isActive: true,
  },
  {
    id: 4,
    code: "GRAB_CUSTOMER",
    name: "Grab (customer pays)",
    zone: "phnom_penh",
    defaultFee: "0.00",
    defaultCost: "0.00",
    costPaidBy: "customer",
    allowsPayOnDelivery: true,
    transitDays: 0,
    sameDayCutoff: null,
    isActive: true,
  },
  {
    id: 5,
    code: "GRAB_SHOP",
    name: "Grab (shop pays)",
    zone: "phnom_penh",
    defaultFee: "1.50",
    defaultCost: "1.50",
    costPaidBy: "shop",
    allowsPayOnDelivery: true,
    transitDays: 0,
    sameDayCutoff: null,
    isActive: true,
  },
];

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

async function renderDeliveryMethods(options?: { failLoad?: boolean; holdSave?: boolean }) {
  let methods = structuredClone(initialMethods);
  let resolveSave: ((res: Response) => void) | undefined;
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];

  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const rawBody =
      typeof init?.body === "string"
        ? init.body
        : input instanceof Request
          ? await input.clone().text()
          : undefined;
    const body = rawBody ? JSON.parse(rawBody) : undefined;
    calls.push({ method, url, body });

    if (url.endsWith("/staff/session")) return json(admin);
    if (url.endsWith("/staff/delivery-methods") && method === "GET") {
      if (options?.failLoad) {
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
      return json(methods);
    }
    if (url.includes("/staff/delivery-methods/") && method === "PUT") {
      if (options?.holdSave) {
        return new Promise<Response>((resolve) => {
          resolveSave = resolve;
        });
      }
      const id = Number(url.split("/").pop());
      const existing = methods.find((m) => m.id === id)!;
      const updated: DeliveryMethod = {
        ...existing,
        ...body,
        defaultFee: Number(body.defaultFee).toFixed(2),
        defaultCost: Number(body.defaultCost).toFixed(2),
      };
      methods = methods.map((m) => (m.id === id ? updated : m));
      return json(updated);
    }
    return json({ status: 404, code: "NOT_FOUND" }, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/delivery-methods"] }),
    context: { queryClient },
  });
  await router.load();
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  if (!options?.failLoad) {
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("HOU")));
  }
  return {
    container,
    calls,
    getResolveSave: () => resolveSave,
    unmount: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("DeliveryMethodsPage", () => {
  test("lists all five seeded delivery methods with transit rules and fees", async () => {
    const { container, unmount } = await renderDeliveryMethods();
    expect(container.textContent).toContain("Pickup");
    expect(container.textContent).toContain("HOU");
    expect(container.textContent).toContain("VET");
    expect(container.textContent).toContain("Grab (customer pays)");
    expect(container.textContent).toContain("Grab (shop pays)");
    expect(container.textContent).toContain("Before 12:00 same day, else next day");
    expect(container.textContent).toContain("Manual only");
    await unmount();
  });

  test("edits a delivery method's fee, cost, transit rule and saves immediately", async () => {
    const { container, calls, unmount } = await renderDeliveryMethods();
    const editButtons = [...container.querySelectorAll<HTMLButtonElement>("table button")].filter(
      (btn) => btn.textContent?.trim() === "Edit",
    );
    // Index 1 is HOU
    await act(async () => editButtons[1].click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Edit HOU",
        ),
      ),
    );

    const feeInput = document.querySelector<HTMLInputElement>("#dm-default-fee")!;
    const costInput = document.querySelector<HTMLInputElement>("#dm-default-cost")!;
    const cutoffInput = document.querySelector<HTMLInputElement>("#dm-same-day-cutoff")!;
    await act(async () => {
      setInputValue(feeInput, "2.25");
      setInputValue(costInput, "1.75");
      setInputValue(cutoffInput, "13:30");
    });

    const saveBtn = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => saveBtn.click());

    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/delivery-methods/2"))).toBe(
          true,
        ),
      ),
    );
    expect(
      calls.find((c) => c.method === "PUT" && c.url.endsWith("/delivery-methods/2"))?.body,
    ).toMatchObject({
      defaultFee: "2.25",
      defaultCost: "1.75",
      transitDays: 1,
      sameDayCutoff: "13:30",
    });
    await act(() =>
      vi.waitFor(() =>
        expect(container.textContent).toContain("Before 13:30 same day, else next day"),
      ),
    );
    await unmount();
  });

  test("rejects a same-day cutoff when transit days is blank", async () => {
    const { container, calls, unmount } = await renderDeliveryMethods();
    const editButtons = [...container.querySelectorAll<HTMLButtonElement>("table button")].filter(
      (btn) => btn.textContent?.trim() === "Edit",
    );
    // Index 0 is PICKUP (transitDays = null)
    await act(async () => editButtons[0].click());
    await act(() =>
      vi.waitFor(() => expect(document.querySelector("#dm-same-day-cutoff")).not.toBeNull()),
    );

    const cutoffInput = document.querySelector<HTMLInputElement>("#dm-same-day-cutoff")!;
    await act(async () => setInputValue(cutoffInput, "12:00"));

    const saveBtn = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => saveBtn.click());

    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Set transit days above 0 before adding a same-day cutoff.",
        ),
      ),
    );
    expect(calls.some((c) => c.method === "PUT")).toBe(false);
    await unmount();
  });

  test("keeps edit sheet open on Escape while saving and shows LoadError on load failure", async () => {
    const { container, getResolveSave, unmount } = await renderDeliveryMethods({ holdSave: true });
    const editButtons = [...container.querySelectorAll<HTMLButtonElement>("table button")].filter(
      (btn) => btn.textContent?.trim() === "Edit",
    );
    await act(async () => editButtons[1].click());
    await act(() => vi.waitFor(() => expect(document.querySelector("#dm-name")).not.toBeNull()));

    const saveBtn = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => saveBtn.click());
    await act(() => vi.waitFor(() => expect(saveBtn.textContent?.trim()).toBe("Saving…")));

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    await act(async () => {
      getResolveSave()?.(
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

    const failed = await renderDeliveryMethods({ failLoad: true });
    await act(() =>
      vi.waitFor(() => expect(failed.container.textContent).toContain("Something went wrong")),
    );
    await failed.unmount();
  });
});
