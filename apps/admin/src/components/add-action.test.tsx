import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function jsonResponse(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
}

async function renderProducts(role: "admin" | "employee") {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith("/api/v1/staff/session")) {
        return Promise.resolve(jsonResponse({ id: 1, fullName: "Test", username: "test", role }));
      }
      if (url.includes("/api/v1/staff/products")) {
        const page = { items: [], page: 9, size: 20, totalItems: 3, totalPages: 1 };
        return Promise.resolve(jsonResponse(page));
      }
      return Promise.resolve(jsonResponse([]));
    }),
  );

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/products?page=9"] }),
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
  await act(() =>
    vi.waitFor(() => expect(container.textContent).toContain("Nothing on this page")),
  );
  return { container, unmount: () => act(async () => root.unmount()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("floating add button on a list page", () => {
  test("opens the same page as the header button and is named for screen readers", async () => {
    const { container, unmount } = await renderProducts("admin");
    const floating = container.querySelector('[data-slot="floating-action"] a');

    expect(floating?.getAttribute("aria-label")).toBe("New product");
    expect(floating?.getAttribute("href")).toBe("/products/new");
    await unmount();
  });

  test("is not there for an employee", async () => {
    const { container, unmount } = await renderProducts("employee");

    expect(container.querySelector('[data-slot="floating-action"]')).toBeNull();
    expect(container.querySelector('a[href="/products/new"]')).toBeNull();
    await unmount();
  });
});
