import {
  getGetStoreSettingsQueryKey,
  type StaffAccount,
  type StoreSetting,
} from "@solid-tech/api-client";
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

const initialSettings: StoreSetting[] = [
  {
    key: "exchange_rate",
    value: "4100",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "reservation_minutes",
    value: "30",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "acknowledged_hold_until",
    value: "19:30",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "business_day_cutoff",
    value: "19:30",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "courier_return_days",
    value: "7",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "change_of_mind_days",
    value: "3",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "exchange_fee",
    value: "2.00",
    updatedBy: null,
    updatedByName: null,
    updatedAt: "2026-12-01T02:00:00Z",
  },
  {
    key: "low_stock_threshold",
    value: "3",
    updatedBy: 1,
    updatedByName: "Chanthy Admin",
    updatedAt: "2026-12-28T02:00:00Z",
  },
];

function json(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
}

function setInputValue(input: HTMLInputElement, value: string) {
  Reflect.set(HTMLInputElement.prototype, "value", value, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

async function renderSettings() {
  let settings = [...initialSettings];
  const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const method = input instanceof Request ? input.method : (init?.method ?? "GET");
    if (url.endsWith("/staff/session")) return json(admin);
    if (url.includes("/staff/settings/") && method === "PUT") {
      const key = url.split("/").pop();
      const bodyText =
        typeof init?.body === "string"
          ? init.body
          : input instanceof Request
            ? await input.text()
            : "{}";
      const parsed = JSON.parse(bodyText) as { value: string };
      const updated: StoreSetting = {
        key: key as StoreSetting["key"],
        value: parsed.value,
        updatedBy: admin.id,
        updatedByName: admin.fullName,
        updatedAt: "2026-12-28T03:00:00Z",
      };
      settings = settings.map((item) => (item.key === key ? updated : item));
      return json(updated);
    }
    return json(settings);
  });
  vi.stubGlobal("fetch", fetchSpy);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ["/settings"] }),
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
  await act(() => vi.waitFor(() => expect(container.textContent).toContain("available units")));
  return { container, fetchSpy, queryClient, unmount: () => act(async () => root.unmount()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("SettingsPage", () => {
  test("renders all 8 store settings and who last changed low stock threshold", async () => {
    const { container, unmount } = await renderSettings();
    for (const key of initialSettings.map((item) => item.key)) {
      expect(container.querySelector(`#setting-${key}`)).not.toBeNull();
    }
    expect(container.textContent).toContain("Last changed by Chanthy Admin");
    await unmount();
  });

  test("editing a setting shows Not saved and saves only that setting", async () => {
    const { container, fetchSpy, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const form = input.closest("form")!;

    await act(async () => {
      setInputValue(input, "4200");
    });
    expect(form.textContent).toContain("Not saved");

    const saveButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => saveButton.click());
    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Last changed by Chanthy Admin")),
    );
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/staff/settings/exchange_rate"),
      expect.objectContaining({ method: "PUT" }),
    );
    await unmount();
  });

  test("invalid value shows ErrorSummary linking to the input and Reset restores saved value", async () => {
    const { container, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-business_day_cutoff")!;
    const form = input.closest("form")!;

    await act(async () => {
      setInputValue(input, "25:00");
    });

    const saveButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => saveButton.click());
    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Use 24-hour HH:MM time (e.g. 19:30).")),
    );
    const errorLink = form.querySelector<HTMLAnchorElement>(
      'a[href="#setting-business_day_cutoff"]',
    );
    expect(errorLink).not.toBeNull();

    const resetButton = Array.from(form.querySelectorAll("button")).find(
      (button) => button.textContent === "Reset",
    )!;
    await act(async () => resetButton.click());
    expect(input.value).toBe("19:30");
    expect(form.textContent).not.toContain("Not saved");
    await unmount();
  });

  test("saving one setting preserves unsaved edits in another row", async () => {
    const { container, unmount } = await renderSettings();
    const rateInput = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const feeInput = container.querySelector<HTMLInputElement>("#setting-exchange_fee")!;
    const feeForm = feeInput.closest("form")!;

    await act(async () => {
      setInputValue(rateInput, "4250");
      setInputValue(feeInput, "3.00");
    });

    const saveFee = feeForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    await act(async () => saveFee.click());
    await act(() =>
      vi.waitFor(() => expect(feeForm.textContent).toContain("Last changed by Chanthy Admin")),
    );

    expect(rateInput.value).toBe("4250");
    expect(rateInput.closest("form")?.textContent).toContain("Not saved");
    await unmount();
  });

  test("offline save shows Try again notice, keeps typed value, and succeeds on retry", async () => {
    let settings = [...initialSettings];
    let failOnce = true;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = input instanceof Request ? input.url : String(input);
        const method = input instanceof Request ? input.method : (init?.method ?? "GET");
        if (url.endsWith("/staff/session")) return json(admin);
        if (url.endsWith("/staff/settings/exchange_rate") && method === "PUT") {
          if (failOnce) {
            failOnce = false;
            throw new TypeError("Failed to fetch");
          }
          const updated: StoreSetting = {
            key: "exchange_rate",
            value: "4300",
            updatedBy: admin.id,
            updatedByName: admin.fullName,
            updatedAt: "2026-12-28T03:00:00Z",
          };
          settings = settings.map((item) => (item.key === "exchange_rate" ? updated : item));
          return json(updated);
        }
        return json(settings);
      }),
    );

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/settings"] }),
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
    await act(() => vi.waitFor(() => expect(container.textContent).toContain("available units")));

    const input = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const form = input.closest("form")!;
    await act(async () => {
      setInputValue(input, "4300");
    });
    await act(async () => {
      form.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    });

    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Couldn't reach Solid Tech")),
    );
    expect(input.value).toBe("4300");

    const tryAgain = Array.from(form.querySelectorAll("button")).find(
      (button) => button.textContent === "Try again",
    )!;
    await act(async () => tryAgain.click());
    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Last changed by Chanthy Admin")),
    );
    expect(form.textContent).not.toContain("Not saved");

    await act(async () => root.unmount());
  });

  test("shows LoadError when store settings fail to load", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.endsWith("/staff/session")) return json(admin);
        return new Response(
          JSON.stringify({
            type: "about:blank",
            title: "Internal error",
            status: 500,
            code: "INTERNAL_ERROR",
          }),
          { status: 500, headers: { "Content-Type": "application/problem+json" } },
        );
      }),
    );

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: ["/settings"] }),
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
    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("Something went wrong")),
    );
    await act(async () => root.unmount());
  });

  test("focus stays in the input while a refused value is corrected", async () => {
    const { container, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-exchange_fee")!;
    const form = input.closest("form")!;

    await act(async () => setInputValue(input, "2.555"));
    await act(async () => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    await act(() => vi.waitFor(() => expect(form.textContent).toContain("up to 2 decimals")));

    input.focus();
    // Another wrong value, so the message under the input changes while typing.
    await act(async () => setInputValue(input, ""));
    await act(() => vi.waitFor(() => expect(form.textContent).toContain("Enter a value.")));
    expect(document.activeElement).toBe(input);
    await unmount();
  });

  test("a row being edited compares with the newest saved value", async () => {
    const { container, queryClient, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const form = input.closest("form")!;

    await act(async () => setInputValue(input, "4150"));
    // Another admin saves 4200 and this list refreshes.
    act(() => {
      queryClient.setQueryData<StoreSetting[]>(getGetStoreSettingsQueryKey(), (settings) =>
        settings?.map((item) =>
          item.key === "exchange_rate"
            ? { ...item, value: "4200", updatedBy: 2, updatedByName: "Other Admin" }
            : item,
        ),
      );
    });
    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Last changed by Other Admin")),
    );
    expect(input.value).toBe("4150");

    await act(async () => setInputValue(input, "4100"));
    expect(form.textContent).toContain("Not saved");
    expect(form.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(false);
    await unmount();
  });

  test("a save shows at once, even when loading the list again fails", async () => {
    const { container, fetchSpy, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const form = input.closest("form")!;
    const answer = fetchSpy.getMockImplementation()!;
    fetchSpy.mockImplementation(async (url, init) => {
      const method = url instanceof Request ? url.method : (init?.method ?? "GET");
      if (method === "GET") throw new TypeError("Failed to fetch");
      return answer(url, init);
    });

    await act(async () => setInputValue(input, "4200"));
    await act(async () => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    await act(() =>
      vi.waitFor(() => expect(form.textContent).toContain("Last changed by Chanthy Admin")),
    );

    await act(async () => setInputValue(input, "4300"));
    const reset = Array.from(form.querySelectorAll("button")).find(
      (button) => button.textContent === "Reset",
    )!;
    await act(async () => reset.click());
    expect(input.value).toBe("4200");
    await unmount();
  });

  test("the error box goes away when the saved value is typed back", async () => {
    const { container, unmount } = await renderSettings();
    const input = container.querySelector<HTMLInputElement>("#setting-exchange_rate")!;
    const form = input.closest("form")!;

    await act(async () => setInputValue(input, "41"));
    await act(async () => form.querySelector<HTMLButtonElement>('button[type="submit"]')!.click());
    await act(() =>
      vi.waitFor(() =>
        expect(form.querySelector('[role="alert"]')?.textContent).toContain("Enter 3500 or more."),
      ),
    );

    input.focus();
    await act(async () => setInputValue(input, "4100"));
    await act(() =>
      vi.waitFor(() => expect(form.textContent).not.toContain("Enter 3500 or more.")),
    );
    expect(document.activeElement).toBe(input);
    await unmount();
  });
});
