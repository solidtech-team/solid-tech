import type { Category } from "@solid-tech/api-client";
import { toast } from "@solid-tech/ui/components/sonner";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const adminSession = { id: 1, fullName: "Chanthy Admin", username: "chanthy", role: "admin" };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function waitFor<T>(check: () => T | null | undefined, timeoutMs = 2000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const value = check();
    if (value != null && value !== false) return value;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
  throw new Error("Timed out waiting for condition");
}

function stubCategories(categories: Category[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith("/api/v1/staff/session")) return Promise.resolve(jsonResponse(adminSession));
      if (url.endsWith("/api/v1/staff/categories"))
        return Promise.resolve(jsonResponse(categories));
      return Promise.resolve(
        jsonResponse({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 }),
      );
    }),
  );
}

async function mountRoute(initialPath: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialPath] }),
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

  return {
    container,
    router,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("CategoriesPage Part 3 rules", () => {
  test("archive confirmation dialog explains that unarchiving later restores only the main category", async () => {
    const categories: Category[] = [
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 0 },
      {
        id: 2,
        parentId: 1,
        name: "Gaming mice",
        slug: "gaming-mice",
        isActive: true,
        activeProductCount: 0,
      },
      {
        id: 3,
        parentId: 1,
        name: "Wireless mice",
        slug: "wireless-mice",
        isActive: true,
        activeProductCount: 0,
      },
    ];

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(categories));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const view = await mountRoute("/products/categories");
    const editMice = await waitFor(() =>
      view.container.querySelector<HTMLButtonElement>('button[aria-label="Edit Mice"]'),
    );

    await act(async () => {
      editMice.click();
    });

    const archiveButton = await waitFor(() =>
      Array.from(document.querySelectorAll("button")).find(
        (btn) => btn.textContent?.trim() === "Archive category",
      ),
    );

    await act(async () => {
      archiveButton.click();
    });

    const dialog = await waitFor(() => document.querySelector('[role="alertdialog"]'));
    expect(dialog.textContent).toContain(
      "It and its 2 sub-categories disappear from the website menu. Past products keep their history. Unarchiving it later brings back only Mice; you unarchive the sub-categories you still need one by one.",
    );

    await view.unmount();
  });

  test("archived sub-category disables Unarchive with parent hint, and unarchiving main shows a toast", async () => {
    const categories: Category[] = [
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: false, activeProductCount: 0 },
      {
        id: 2,
        parentId: 1,
        name: "Gaming mice",
        slug: "gaming-mice",
        isActive: false,
        activeProductCount: 0,
      },
      {
        id: 3,
        parentId: 1,
        name: "Wireless mice",
        slug: "wireless-mice",
        isActive: false,
        activeProductCount: 0,
      },
    ];
    const unarchivedMice: Category = { ...categories[0], isActive: true };
    const toastSpy = vi.spyOn(toast, "success");

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories/1/unarchive") && init?.method === "POST") {
          return Promise.resolve(jsonResponse(unarchivedMice));
        }
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(categories));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const view = await mountRoute("/products/categories?tab=archived");

    // Both table and stacked phone views disable Unarchive for archived child under archived Mice.
    const unarchiveGamingButtons = await waitFor(() => {
      const buttons = view.container.querySelectorAll<HTMLButtonElement>(
        'button[aria-label="Unarchive Gaming mice"]',
      );
      return buttons.length >= 2 ? buttons : null;
    });
    for (const button of unarchiveGamingButtons) {
      expect(button.disabled).toBe(true);
    }
    expect(view.container.textContent).toContain("Unarchive Mice first.");

    // Unarchiving Mice succeeds and fires the Sonner toast about its 2 archived sub-categories.
    const unarchiveMice = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Unarchive Mice"]',
    );
    expect(unarchiveMice).not.toBeNull();
    expect(unarchiveMice?.disabled).toBe(false);

    await act(async () => {
      unarchiveMice?.click();
    });

    await waitFor(() => toastSpy.mock.calls.length > 0);
    expect(toastSpy).toHaveBeenCalledWith("Mice is back on the website.", {
      description: "Its 2 sub-categories stay archived; unarchive the ones you still need.",
    });
    // The pressed button's row leaves the list, so the title takes the focus.
    await waitFor(() => document.activeElement?.tagName === "H1");

    await view.unmount();
  });

  test("the chips switch between In use and Archived, and Back brings the chosen one", async () => {
    stubCategories([
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 4 },
      { id: 2, parentId: null, name: "Fans", slug: "fans", isActive: false, activeProductCount: 0 },
    ]);
    const { container, router, unmount } = await mountRoute("/products/categories");
    const archivedChip = await waitFor(() =>
      [...container.querySelectorAll<HTMLElement>('[role="group"][aria-label="Show"] button')].find(
        (chip) => chip.textContent === "Archived 1",
      ),
    );
    await act(async () => archivedChip.click());
    await waitFor(() => container.querySelector('button[aria-label="Unarchive Fans"]'));
    expect(router.state.location.search).toEqual({ tab: "archived" });

    await act(() => router.navigate({ to: "/products" }));
    await act(async () => router.history.back());

    await waitFor(() => container.querySelector('button[aria-label="Unarchive Fans"]'));
    const pressed = container.querySelector('[aria-label="Show"] [aria-pressed="true"]');
    expect(pressed?.textContent).toBe("Archived 1");
    await unmount();
  });

  test("a click anywhere in a row opens the category; an archived row stays closed", async () => {
    stubCategories([
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 4 },
      { id: 2, parentId: null, name: "Fans", slug: "fans", isActive: false, activeProductCount: 0 },
    ]);
    const archived = await mountRoute("/products/categories?tab=archived");
    const fans = await waitFor(() =>
      archived.container.querySelector('button[aria-label="Unarchive Fans"]'),
    );
    await act(async () => fans.closest("tr")?.querySelector("td")?.click());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(archived.container.querySelector('button[aria-label^="Edit"]')).toBeNull();
    await archived.unmount();

    const inUse = await mountRoute("/products/categories");
    const mice = await waitFor(() =>
      inUse.container.querySelector('button[aria-label="Edit Mice"]'),
    );
    await act(async () => mice.closest("tr")?.querySelector<HTMLElement>("td + td")?.click());
    const sheet = await waitFor(() => document.querySelector('[role="dialog"]'));
    expect(sheet.textContent).toContain("Archive category");
    await inUse.unmount();
  });

  test("keeps the category sheet and archive confirm dialog open while saving, and shows a failed save with typed values", async () => {
    const categories: Category[] = [
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 0 },
    ];
    let resolveUpdate!: (response: Response) => void;
    let resolveArchive!: (response: Response) => void;

    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories/1/archive") && init?.method === "POST") {
          return new Promise<Response>((resolve) => {
            resolveArchive = resolve;
          });
        }
        if (url.endsWith("/api/v1/staff/categories/1") && init?.method === "PATCH") {
          return new Promise<Response>((resolve) => {
            resolveUpdate = resolve;
          });
        }
        if (url.endsWith("/api/v1/staff/categories"))
          return Promise.resolve(jsonResponse(categories));
        return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
      }),
    );

    const view = await mountRoute("/products/categories");
    const editMice = await waitFor(() =>
      view.container.querySelector<HTMLButtonElement>('button[aria-label="Edit Mice"]'),
    );
    await act(async () => {
      editMice.click();
    });

    const nameInput = await waitFor(() =>
      document.querySelector<HTMLInputElement>("#category-name"),
    );
    await act(async () => {
      Reflect.set(HTMLInputElement.prototype, "value", "Gaming Mice", nameInput);
      nameInput.dispatchEvent(new Event("input", { bubbles: true }));
      nameInput.dispatchEvent(new Event("change", { bubbles: true }));
    });

    const submitButton = document.querySelector<HTMLButtonElement>(
      '[data-slot="sheet-content"] button[type="submit"]',
    );
    await act(async () => {
      submitButton?.click();
    });
    await waitFor(() => submitButton?.textContent?.trim() === "Saving…");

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
        jsonResponse(
          { type: "about:blank", title: "Internal error", status: 500, code: "INTERNAL_ERROR" },
          500,
        ),
      );
    });

    await waitFor(() =>
      document
        .querySelector('[data-slot="sheet-content"]')
        ?.textContent?.includes("Something went wrong"),
    );
    expect(document.querySelector<HTMLInputElement>("#category-name")?.value).toBe("Gaming Mice");

    // Archive confirm dialog also stays open while archiving.
    const archiveTrigger = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="sheet-content"] button'),
    ].find((btn) => btn.textContent?.trim() === "Archive category");
    await act(async () => {
      archiveTrigger?.click();
    });

    const alertDialog = await waitFor(() => document.querySelector('[role="alertdialog"]'));
    const confirmArchive = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Archive category",
    );
    await act(async () => {
      confirmArchive?.click();
    });
    await waitFor(() => confirmArchive?.textContent?.trim() === "Archiving…");

    const keepButton = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Keep category",
    );
    expect(keepButton?.disabled).toBe(true);
    const closeX = [...alertDialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (btn) => btn.textContent?.trim() === "Close",
    );
    expect(closeX).toBeDefined();

    await act(async () => {
      keepButton?.click();
      closeX?.click();
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
      overlay?.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      overlay?.click();
    });
    expect(document.querySelector('[role="alertdialog"]')).not.toBeNull();

    // Finish archive with failure -> confirm dialog closes and toast runs, sheet still closable.
    await act(async () => {
      resolveArchive(
        jsonResponse(
          { type: "about:blank", title: "Internal error", status: 500, code: "INTERNAL_ERROR" },
          500,
        ),
      );
    });
    await waitFor(() => document.querySelector('[role="alertdialog"]') === null);

    // Once settled, Escape closes the category sheet.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await waitFor(() => document.querySelector('[data-slot="sheet-content"]') === null);

    await view.unmount();
  });

  test("closes after a save without waiting for the list, and opens again with the saved name", async () => {
    const mice: Category = {
      id: 1,
      parentId: null,
      name: "Mice",
      slug: "mice",
      isActive: true,
      activeProductCount: 0,
    };
    let saved = false;
    vi.stubGlobal(
      "fetch",
      vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith("/api/v1/staff/session"))
          return Promise.resolve(jsonResponse(adminSession));
        if (url.endsWith("/api/v1/staff/categories/1") && init?.method === "PATCH") {
          saved = true;
          return Promise.resolve(jsonResponse({ ...mice, name: "Gaming Mice" }));
        }
        // The refresh after the save never answers.
        if (saved) return new Promise<Response>(() => {});
        return Promise.resolve(jsonResponse([mice]));
      }),
    );

    const view = await mountRoute("/products/categories");
    const editButton = (name: string) =>
      waitFor(() =>
        view.container.querySelector<HTMLButtonElement>(`button[aria-label="Edit ${name}"]`),
      );
    const nameInput = () =>
      waitFor(() => document.querySelector<HTMLInputElement>("#category-name"));

    const editMice = await editButton("Mice");
    await act(async () => editMice.click());
    const input = await nameInput();
    await act(async () => {
      Reflect.set(HTMLInputElement.prototype, "value", "Gaming Mice", input);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      document
        .querySelector<HTMLButtonElement>('[data-slot="sheet-content"] button[type="submit"]')
        ?.click();
    });
    await waitFor(() => document.querySelector('[data-slot="sheet-content"]') === null);

    const editGamingMice = await editButton("Gaming Mice");
    await act(async () => editGamingMice.click());
    expect((await nameInput()).value).toBe("Gaming Mice");
    await view.unmount();
  });
});
