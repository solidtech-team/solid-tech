import type { StaffAccount } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const account = (values: Partial<StaffAccount>): StaffAccount => ({
  id: 1,
  fullName: "Chanthy Admin",
  username: "chanthy",
  role: "admin",
  isActive: true,
  mustChangePassword: false,
  createdAt: "2026-12-01T02:00:00Z",
  ...values,
});

const accounts = [
  account({}),
  account({ id: 2, fullName: "Dara Kim", username: "dara", role: "employee", isActive: false }),
  account({
    id: 3,
    fullName: "Sok San",
    username: "sok",
    role: "employee",
    mustChangePassword: true,
  }),
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
}

async function renderStaff() {
  let staff = accounts;
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.endsWith("/staff/session")) return json(accounts[0]);
    if (url.endsWith("/2/reactivate")) {
      staff = staff.map((person) => ({ ...person, isActive: true }));
      return json(staff[1]);
    }
    return json(staff);
  });
  vi.stubGlobal("fetch", fetchSpy);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/staff"] }),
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
  await act(() => vi.waitFor(() => expect(container.textContent).toContain("Sok San")));
  const rowOf = (name: string) =>
    [...container.querySelectorAll("tbody tr")].find((row) => row.textContent?.includes(name));
  return { container, rowOf, unmount: () => act(async () => root.unmount()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("StaffPage", () => {
  test("shows each person's role and only the statuses that need attention", async () => {
    const { container, rowOf, unmount } = await renderStaff();
    expect(rowOf("Sok San")?.textContent).toContain("Temporary password");
    expect(rowOf("Dara Kim")?.textContent).toContain("Deactivated");
    const badges = [...(rowOf("Chanthy Admin")?.querySelectorAll('[data-slot="badge"]') ?? [])];
    expect(badges.map((badge) => badge.textContent)).toEqual(["Admin"]);
    // Deactivated people come last.
    expect(container.querySelector("tbody tr:last-child")?.textContent).toContain("Dara Kim");
    await unmount();
  });

  test("a click in a row opens the account; a deactivated person's row stays closed", async () => {
    const { rowOf, unmount } = await renderStaff();
    await act(async () => rowOf("Dara Kim")?.querySelector("td")?.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(rowOf("Dara Kim")?.querySelector('button[aria-label^="Edit"]')).toBeNull();

    await act(async () => rowOf("Sok San")?.querySelectorAll("td")[1].click());
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[role="dialog"]')?.textContent).toContain("Edit Sok San"),
      ),
    );
    await unmount();
  });

  test("Reactivate brings the person back and moves the focus to the title", async () => {
    const { container, rowOf, unmount } = await renderStaff();
    const reactivate = rowOf("Dara Kim")?.querySelector<HTMLButtonElement>(
      'button[aria-label="Reactivate Dara Kim"]',
    );
    await act(async () => reactivate?.click());
    await act(() => vi.waitFor(() => expect(document.activeElement?.tagName).toBe("H1")));
    expect(container.querySelector('button[aria-label="Edit Dara Kim"]')).not.toBeNull();
    expect(container.textContent).not.toContain("Deactivated");
    await unmount();
  });
});
