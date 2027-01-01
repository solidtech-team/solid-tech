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

  test("keeps the staff sheet and deactivate dialog open while saving, and shows a failed save with typed values", async () => {
    let resolveUpdate!: (response: Response) => void;
    let resolveDeactivate!: (response: Response) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith("/staff/session")) return Promise.resolve(json(accounts[0]));
        if (url.endsWith("/staff/accounts/3/deactivate") && init?.method === "POST") {
          return new Promise<Response>((resolve) => {
            resolveDeactivate = resolve;
          });
        }
        if (url.endsWith("/staff/accounts/3") && init?.method === "PATCH") {
          return new Promise<Response>((resolve) => {
            resolveUpdate = resolve;
          });
        }
        return Promise.resolve(json(accounts));
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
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

    const sokRow = [...container.querySelectorAll("tbody tr")].find((row) =>
      row.textContent?.includes("Sok San"),
    );
    await act(async () => {
      sokRow?.querySelectorAll("td")[1]?.click();
    });
    await act(() =>
      vi.waitFor(() =>
        expect(document.querySelector('[data-slot="sheet-content"]')?.textContent).toContain(
          "Edit Sok San",
        ),
      ),
    );

    const nameInput = document.querySelector<HTMLInputElement>("#staff-full-name")!;
    await act(async () => {
      Reflect.set(HTMLInputElement.prototype, "value", "Sok San Updated", nameInput);
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      nameInput.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const saveButton = document.querySelector<HTMLButtonElement>(
      '[data-slot="sheet-content"] button[type="submit"][form="edit-staff-form"]',
    )!;
    await act(async () => {
      saveButton.click();
    });
    await act(() => vi.waitFor(() => expect(saveButton.textContent?.trim()).toBe("Saving…")));

    const cancelButton = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.textContent?.trim() === "Cancel");
    expect(cancelButton?.disabled).toBe(true);

    // Attempt Cancel, X, Escape, and outside click while saving.
    await act(async () => {
      cancelButton?.click();
      document.querySelector<HTMLButtonElement>('[data-slot="sheet-close"]')?.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const overlay = document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]');
      overlay?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      overlay?.click();
    });
    expect(document.querySelector('[data-slot="sheet-content"]')).not.toBeNull();

    // Save fails -> sheet stays open with the error and typed value.
    await act(async () => {
      resolveUpdate(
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
    expect(document.querySelector<HTMLInputElement>("#staff-full-name")?.value).toBe(
      "Sok San Updated",
    );

    // Deactivate confirm dialog also stays open while deactivating.
    const deactivateTrigger = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.textContent?.trim() === "Deactivate");
    await act(async () => {
      deactivateTrigger?.click();
    });
    await act(() =>
      vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull()),
    );

    const alertDialog = document.querySelector('[role="alertdialog"]')!;
    const confirmDeactivate = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Deactivate Sok San",
    )!;
    await act(async () => {
      confirmDeactivate.click();
    });
    await act(() =>
      vi.waitFor(() => expect(confirmDeactivate.textContent?.trim()).toBe("Deactivating…")),
    );

    const dialogCancel = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Cancel",
    );
    expect(dialogCancel?.disabled).toBe(true);
    const closeX = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Close",
    );
    expect(closeX).toBeDefined();

    await act(async () => {
      dialogCancel?.click();
      closeX?.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
      overlay?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      overlay?.click();
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    // Finish deactivate with failure, then confirm sheet closes on Escape once settled.
    await act(async () => {
      resolveDeactivate(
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
      vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull()),
    );

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await act(() =>
      vi.waitFor(() => expect(document.querySelector('[data-slot="sheet-content"]')).toBeNull()),
    );

    await act(async () => root.unmount());
  });

  test("closes after a save without waiting for the list, and opens again with the saved role", async () => {
    const { rowOf, unmount } = await renderStaff();
    vi.stubGlobal(
      "fetch",
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) =>
        init?.method === "PATCH"
          ? Promise.resolve(json({ ...accounts[2], role: "admin" }))
          : // The refresh after the save never answers.
            new Promise<Response>(() => {}),
      ),
    );
    const openSokSan = () =>
      act(async () => {
        rowOf("Sok San")?.querySelectorAll("td")[1]?.click();
      });
    const sheet = () => document.querySelector('[data-slot="sheet-content"]');
    const roleButton = (name: string) =>
      [...document.querySelectorAll<HTMLButtonElement>("#staff-role button")].find(
        (button) => button.textContent?.trim() === name,
      );

    await openSokSan();
    await act(() => vi.waitFor(() => expect(sheet()).not.toBeNull()));
    await act(async () => roleButton("Admin")?.click());
    await act(async () => {
      document.querySelector<HTMLButtonElement>('button[form="edit-staff-form"]')?.click();
    });
    await act(() => vi.waitFor(() => expect(sheet()).toBeNull()));

    await openSokSan();
    await act(() => vi.waitFor(() => expect(sheet()).not.toBeNull()));
    expect(roleButton("Admin")?.getAttribute("aria-checked")).toBe("true");
    await unmount();
  });
});
