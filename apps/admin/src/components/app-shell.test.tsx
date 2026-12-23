import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function renderShell(role: "admin" | "employee") {
  let signedIn = true;
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init?.method ?? "GET");
    const isSession = url.endsWith("/api/v1/staff/session");
    if (isSession && method === "DELETE") {
      signedIn = false;
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (isSession && !signedIn) return Promise.resolve(new Response(null, { status: 401 }));
    const body = isSession ? { id: 1, fullName: "Test Person", username: "test", role } : [];
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } }),
    );
  });
  vi.stubGlobal("fetch", fetchMock);

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/customers"] }),
    context: { queryClient },
  });
  await router.load();

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  // The first navigation is the laptop sidebar; the second is the phone's tab bar.
  const sidebar = container.querySelector("nav");
  if (!sidebar) throw new Error("no sidebar");
  return { sidebar, router, unmount: () => act(async () => root.unmount()) };
}

const groupsIn = (sidebar: Element) =>
  [...sidebar.querySelectorAll("ul")].map((group) =>
    [...group.querySelectorAll("a")].map((link) => link.textContent),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("sidebar", () => {
  test("shows an admin the menu in four groups and marks the open page", async () => {
    const { sidebar, unmount } = await renderShell("admin");

    expect(groupsIn(sidebar)).toEqual([
      ["Overview", "Sell", "Orders"],
      ["Products", "Stock", "Buying"],
      ["Customers", "Warranty"],
      ["Reports", "Settings"],
    ]);
    expect(sidebar.querySelector('ul [aria-current="page"]')?.textContent).toBe("Customers");
    await unmount();
  });

  test("leaves out the group an employee can't open", async () => {
    const { sidebar, unmount } = await renderShell("employee");

    expect(groupsIn(sidebar)).toEqual([
      ["Overview", "Sell", "Orders"],
      ["Products", "Stock"],
      ["Customers", "Warranty"],
    ]);
    await unmount();
  });

  test("signs out from the menu under the person's name", async () => {
    const { sidebar, router, unmount } = await renderShell("admin");

    const trigger = sidebar.querySelector<HTMLElement>('[aria-label="Test Person, Admin"]');
    await act(async () => trigger?.click());
    const signOut = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === "Sign out",
    );
    await act(async () => signOut?.click());
    await act(() => vi.waitFor(() => expect(router.state.location.pathname).toBe("/login")));
    await unmount();
  });
});

describe("control sizes", () => {
  test("are dense in the admin, and stay full size on the POS", async () => {
    const { router, unmount } = await renderShell("admin");
    expect(document.documentElement.dataset.density).toBe("dense");

    await act(() => router.navigate({ to: "/pos" }));
    expect(document.documentElement.dataset.density).toBeUndefined();

    await act(() => router.navigate({ to: "/stock" }));
    expect(document.documentElement.dataset.density).toBe("dense");
    await unmount();
  });
});
