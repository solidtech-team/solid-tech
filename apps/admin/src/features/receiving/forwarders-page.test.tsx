import type { Forwarder } from "@solid-tech/api-client";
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
import { ForwardersPage } from "@/features/receiving/forwarders-page";
import {
  getAdminOnlySection,
  getVisibleNavGroups,
  isNavItemActive,
  StaffSessionContext,
} from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const initialForwarders: Forwarder[] = [
  { id: 1, name: "CTT", feeBasis: "volume", isActive: true, note: "Big shipments" },
  { id: 2, name: "LODA", feeBasis: "weight", isActive: true, note: null },
  { id: 3, name: "Old Express", feeBasis: "weight", isActive: false, note: "Stopped using" },
];

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  Reflect.set(proto, "value", value, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

async function renderForwarders(starting: Forwarder[] = initialForwarders) {
  let list = [...starting];
  const calls: Array<{ method: string; url: string; body?: unknown }> = [];

  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const parsedBody = rawBody ? JSON.parse(rawBody) : undefined;
    calls.push({ method, url, body: parsedBody });

    if (url.endsWith("/api/v1/staff/forwarders") && method === "GET") {
      return json(list);
    }
    if (url.endsWith("/api/v1/staff/forwarders") && method === "POST") {
      const created: Forwarder = {
        id: 10,
        name: parsedBody.name,
        feeBasis: parsedBody.feeBasis,
        isActive: true,
        note: parsedBody.note ?? null,
      };
      list = [created, ...list];
      return json(created, 201);
    }
    if (url.endsWith("/api/v1/staff/forwarders/2") && method === "PUT") {
      list = list.map((f) =>
        f.id === 2
          ? { ...f, name: parsedBody.name, feeBasis: parsedBody.feeBasis, note: parsedBody.note }
          : f,
      );
      return json(list.find((f) => f.id === 2));
    }
    if (url.endsWith("/api/v1/staff/forwarders/2/archive") && method === "POST") {
      list = list.map((f) => (f.id === 2 ? { ...f, isActive: false } : f));
      return json(list.find((f) => f.id === 2));
    }
    if (url.endsWith("/api/v1/staff/forwarders/3/unarchive") && method === "POST") {
      list = list.map((f) => (f.id === 3 ? { ...f, isActive: true } : f));
      return json(list.find((f) => f.id === 3));
    }
    return json({ status: 404, code: "NOT_FOUND" }, 404);
  });
  vi.stubGlobal("fetch", fetchSpy);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const rootRoute = createRootRoute();
  const settingsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/settings",
    component: () => <div>Settings</div>,
  });
  const staffRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/staff",
    component: () => <div>Staff</div>,
  });
  const forwardersRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/forwarders",
    component: ForwardersPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([settingsRoute, staffRoute, forwardersRoute]),
    history: createMemoryHistory({ initialEntries: ["/forwarders"] }),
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
  await act(() => vi.waitFor(() => expect(container.textContent).toContain("LODA")));
  return {
    container,
    calls,
    unmount: () => act(async () => root.unmount()),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ForwardersPage", () => {
  test("/forwarders is admin-only and highlights Settings in navigation", () => {
    expect(getAdminOnlySection("/forwarders")?.title).toBe("Forwarders");
    const settingsNav = getVisibleNavGroups("admin")
      .flat()
      .find((item) => item.to === "/settings");
    expect(settingsNav).toBeDefined();
    expect(isNavItemActive(settingsNav!, "/forwarders")).toBe(true);
  });

  test("lists active forwarders before archived and unarchives an archived row", async () => {
    const { container, calls, unmount } = await renderForwarders();
    const rows = [...container.querySelectorAll("tbody tr")];
    expect(rows.map((r) => r.textContent)).toHaveLength(3);
    expect(rows[2].textContent).toContain("Old Express");
    expect(rows[2].textContent).toContain("Archived");

    const unarchiveBtn = rows[2].querySelector<HTMLButtonElement>(
      'button[aria-label="Unarchive Old Express"]',
    );
    await act(async () => unarchiveBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/3/unarchive"))).toBe(true),
      ),
    );
    await act(() => vi.waitFor(() => expect(document.activeElement?.tagName).toBe("H1")));
    await unmount();
  });

  test("creates a new forwarder through the side sheet", async () => {
    const { container, calls, unmount } = await renderForwarders();
    const addButton = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Add forwarder"),
    );
    await act(async () => addButton?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Add forwarder"),
      ),
    );

    const nameInput = document.querySelector<HTMLInputElement>("#forwarder-name")!;
    await act(async () => setInputValue(nameInput, "FastCargo"));

    const submitButton = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit");
    await act(async () => submitButton?.click());

    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/forwarders"))).toBe(true),
      ),
    );
    const postCall = calls.find((c) => c.method === "POST" && c.url.endsWith("/forwarders"));
    expect(postCall?.body).toEqual({ name: "FastCargo", feeBasis: "weight", note: null });
    await unmount();
  });

  test("edits and archives a forwarder from the side sheet", async () => {
    const { container, calls, unmount } = await renderForwarders();
    const editLoda = container.querySelector<HTMLButtonElement>('button[aria-label="Edit LODA"]');
    await act(async () => editLoda?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Edit LODA",
        ),
      ),
    );

    const nameInput = document.querySelector<HTMLInputElement>("#forwarder-name")!;
    await act(async () => setInputValue(nameInput, "LODA Express"));
    const saveButton = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit");
    await act(async () => saveButton?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "PUT" && c.url.endsWith("/forwarders/2"))).toBe(true),
      ),
    );
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({
      name: "LODA Express",
      feeBasis: "weight",
      note: null,
    });

    // Reopen and archive via confirm dialog
    await act(() =>
      vi.waitFor(() =>
        expect(container.querySelector('button[aria-label="Edit LODA Express"]')).not.toBeNull(),
      ),
    );
    const editUpdated = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit LODA Express"]',
    );
    await act(async () => editUpdated?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Archive forwarder",
        ),
      ),
    );

    const archiveTrigger = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.textContent?.trim() === "Archive");
    await act(async () => archiveTrigger?.click());
    await act(() =>
      vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()),
    );

    const confirmBtn = [
      ...document.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button'),
    ].find((btn) => btn.textContent?.includes("Archive LODA Express"));
    await act(async () => confirmBtn?.click());
    await act(() =>
      vi.waitFor(() =>
        expect(calls.some((c) => c.method === "POST" && c.url.endsWith("/2/archive"))).toBe(true),
      ),
    );
    await unmount();
  });

  test("refused save (duplicate name) and pending save keep the forwarder sheet open", async () => {
    let resolveCreate!: (res: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        const method = (
          init?.method ?? (input instanceof Request ? input.method : "GET")
        ).toUpperCase();
        if (url.endsWith("/api/v1/staff/forwarders") && method === "GET") {
          return Promise.resolve(json(initialForwarders));
        }
        if (url.endsWith("/api/v1/staff/forwarders") && method === "POST") {
          return new Promise<Response>((resolve) => {
            resolveCreate = resolve;
          });
        }
        return Promise.resolve(json({ status: 404, code: "NOT_FOUND" }, 404));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const rootRoute = createRootRoute();
    const settingsRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/settings",
      component: () => <div>Settings</div>,
    });
    const staffRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/staff",
      component: () => <div>Staff</div>,
    });
    const forwardersRoute = createRoute({
      getParentRoute: () => rootRoute,
      path: "/forwarders",
      component: ForwardersPage,
    });
    const router = createRouter({
      routeTree: rootRoute.addChildren([settingsRoute, staffRoute, forwardersRoute]),
      history: createMemoryHistory({ initialEntries: ["/forwarders"] }),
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
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("LODA")));

    const addButton = [...container.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("Add forwarder"),
    );
    await act(async () => addButton?.click());
    await act(() =>
      vi.waitFor(() => expect(document.querySelector("#forwarder-name")).not.toBeNull()),
    );

    const nameInput = document.querySelector<HTMLInputElement>("#forwarder-name")!;
    await act(async () => setInputValue(nameInput, "LODA"));
    const submitButton = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.getAttribute("type") === "submit")!;
    await act(async () => submitButton.click());
    await act(() => vi.waitFor(() => expect(submitButton.textContent?.trim()).toBe("Saving…")));

    // Escape and X don't close the sheet while saving.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      document.querySelector<HTMLButtonElement>('[data-slot="sheet-close"]')?.click();
    });
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    // Server refuses duplicate name -> sheet stays open with notice and typed value.
    await act(async () => {
      resolveCreate(
        new Response(
          JSON.stringify({
            type: "about:blank",
            title: "Conflict",
            status: 409,
            code: "FORWARDER_NAME_EXISTS",
          }),
          { status: 409, headers: { "Content-Type": "application/problem+json" } },
        ),
      );
    });
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "That forwarder name is already in use.",
        ),
      ),
    );
    expect(document.querySelector<HTMLInputElement>("#forwarder-name")?.value).toBe("LODA");

    await act(async () => root.unmount());
  });
});
