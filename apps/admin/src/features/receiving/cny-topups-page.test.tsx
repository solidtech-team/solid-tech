import type { CnyTopupListResponse } from "@solid-tech/api-client";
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
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { CnyTopupsPage, formatTopupRate } from "@/features/receiving/cny-topups-page";
import { formatCny, formatUsd } from "@/lib/format";
import { getAdminOnlySection, getVisibleNavGroups, StaffSessionContext } from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const emptySummary: CnyTopupListResponse = {
  balance: {
    cnyBalance: "0.00",
    usdValue: "0.00",
    averageRate: null,
  },
  items: [],
};

const populatedSummary: CnyTopupListResponse = {
  balance: {
    cnyBalance: "5350.00",
    usdValue: "800.00",
    averageRate: "6.687500",
  },
  items: [
    {
      id: 2,
      toppedUpOn: "2026-12-21",
      usdAmount: "300.00",
      cnyAmount: "2070.00",
      rate: "6.900000",
      note: null,
      editable: true,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-21T08:00:00Z",
    },
    {
      id: 1,
      toppedUpOn: "2026-12-20",
      usdAmount: "500.00",
      cnyAmount: "3280.00",
      rate: "6.560000",
      note: "Alipay top-up via ABA",
      editable: true,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto =
    input instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function renderTopupsPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const rootRoute = createRootRoute();
  const topupsRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: "/buying/top-ups",
    component: CnyTopupsPage,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([topupsRoute]),
    history: createMemoryHistory({ initialEntries: ["/buying/top-ups"] }),
  });

  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  return {
    container,
    async mount() {
      await router.load();
      await act(async () => {
        root.render(
          <QueryClientProvider client={queryClient}>
            <StaffSessionContext
              value={{
                id: 1,
                fullName: "Chanthy Admin",
                username: "chanthy",
                role: "admin",
                mustChangePassword: false,
              }}
            >
              <RouterProvider router={router} />
            </StaffSessionContext>
          </QueryClientProvider>,
        );
      });
      await flushUi();
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
      container.remove();
      queryClient.clear();
    },
  };
}

let mounted: ReturnType<typeof renderTopupsPage> | null = null;

beforeEach(() => {
  mounted = null;
});

afterEach(async () => {
  if (mounted) {
    await mounted.unmount();
  }
  vi.unstubAllGlobals();
});

describe("CNY top-ups formatting & navigation", () => {
  test("formats USD, CNY and top-up rate cleanly without float math", () => {
    expect(formatUsd("800.00")).toBe("$800.00");
    expect(formatCny("5350.00")).toBe("¥5,350.00");
    expect(formatTopupRate("6.560000")).toBe("6.56");
    expect(formatTopupRate("6.857710")).toBe("6.85771");
    expect(formatTopupRate("6.687500")).toBe("6.6875");
  });

  test("Buying nav item and /buying route are admin-only", () => {
    expect(
      getVisibleNavGroups("admin")
        .flat()
        .some((item) => item.to === "/buying"),
    ).toBe(true);
    expect(
      getVisibleNavGroups("employee")
        .flat()
        .some((item) => item.to === "/buying"),
    ).toBe(false);
    expect(getAdminOnlySection("/buying/top-ups")?.title).toBe("Buying");
  });
});

describe("CnyTopupsPage", () => {
  test("shows empty balance summary and calm empty state when no top-ups exist", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(emptySummary)),
    );

    mounted = renderTopupsPage();
    await mounted.mount();

    const text = mounted.container.textContent ?? "";
    expect(text).toContain("¥0.00");
    expect(text).toContain("$0.00");
    expect(text).toContain("—");
    expect(text).toContain("No top-ups yet");
  });

  test("displays live balance, 6-decimal average rate and top-ups with trimmed rates", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(populatedSummary)),
    );

    mounted = renderTopupsPage();
    await mounted.mount();

    const text = mounted.container.textContent ?? "";
    expect(text).toContain("¥5,350.00");
    expect(text).toContain("$800.00");
    expect(text).toContain("6.687500");
    expect(text).toContain("$500.00");
    expect(text).toContain("¥3,280.00");
    expect(text).toContain("6.56");
    expect(text).toContain("Alipay top-up via ABA");
    expect([...mounted.container.querySelectorAll("thead th")].map((th) => th.textContent)).toEqual(
      ["Date", "Note", "Recorded by", "USD exchanged", "CNY received", "Rate"],
    );
  });

  test("records a new top-up via the Add top-up dialog and refreshes the balance", async () => {
    let summary = emptySummary;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/api/v1/staff/cny-topups") && method === "GET") {
        return jsonResponse(summary);
      }
      if (url.endsWith("/api/v1/staff/cny-topups") && method === "POST") {
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
          toppedUpOn: string;
          usdAmount: string;
          cnyAmount: string;
          note: string | null;
        };
        expect(body).toEqual({
          toppedUpOn: "2026-12-20",
          usdAmount: "500.00",
          cnyAmount: "3280.00",
          note: "Alipay top-up",
        });
        summary = {
          balance: {
            cnyBalance: "3280.00",
            usdValue: "500.00",
            averageRate: "6.560000",
          },
          items: [
            {
              id: 1,
              toppedUpOn: "2026-12-20",
              usdAmount: "500.00",
              cnyAmount: "3280.00",
              rate: "6.560000",
              note: "Alipay top-up",
              editable: true,
              createdBy: 1,
              createdByName: "Chanthy Admin",
              createdAt: "2026-12-20T08:00:00Z",
            },
          ],
        };
        return jsonResponse(summary.items[0], 201);
      }
      return jsonResponse({ title: "Not found", status: 404, code: "NOT_FOUND" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    mounted = renderTopupsPage();
    await mounted.mount();

    const addButtons = Array.from(mounted.container.querySelectorAll("button")).filter((button) =>
      button.textContent?.includes("Add top-up"),
    );
    expect(addButtons.length).toBeGreaterThan(0);

    await act(async () => {
      addButtons[0].click();
    });
    await flushUi();

    const dateInput = document.getElementById("cny-topup-date") as HTMLInputElement;
    const usdInput = document.getElementById("cny-topup-usd") as HTMLInputElement;
    const cnyInput = document.getElementById("cny-topup-cny") as HTMLInputElement;
    const noteInput = document.getElementById("cny-topup-note") as HTMLTextAreaElement;

    await act(async () => {
      setInputValue(dateInput, "2026-12-20");
      setInputValue(usdInput, "500.00");
      setInputValue(cnyInput, "3280.00");
      setInputValue(noteInput, "Alipay top-up");
    });

    const saveButton = Array.from(document.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Save top-up"),
    );
    expect(saveButton).toBeTruthy();

    await act(async () => {
      saveButton!.click();
    });
    await flushUi();

    const text = mounted.container.textContent ?? "";
    expect(text).toContain("¥3,280.00");
    expect(text).toContain("$500.00");
    expect(text).toContain("6.560000");
  });

  test("the first Save on an empty top-up shows what is missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse(emptySummary)),
    );
    mounted = renderTopupsPage();
    await mounted.mount();

    const addButton = Array.from(mounted.container.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Add top-up"),
    );
    await act(async () => addButton!.click());
    await flushUi();
    const saveButton = Array.from(document.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Save top-up"),
    );
    await act(async () => saveButton!.click());
    await flushUi();

    const links = Array.from(document.querySelectorAll('[data-slot="error-summary"] a'));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#cny-topup-usd",
      "#cny-topup-cny",
    ]);
  });

  test("edits an editable top-up, hides Edit on locked rows, and surfaces 409 CNY_TOPUP_LOCKED", async () => {
    let summary: CnyTopupListResponse = {
      balance: {
        cnyBalance: "5350.00",
        usdValue: "800.00",
        averageRate: "6.687500",
      },
      items: [
        {
          ...populatedSummary.items[0],
          editable: true,
        },
        {
          ...populatedSummary.items[1],
          editable: false,
        },
      ],
    };

    let rejectNextPatch = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = (init?.method ?? "GET").toUpperCase();
      if (url.endsWith("/api/v1/staff/cny-topups") && method === "GET") {
        return jsonResponse(summary);
      }
      if (url.endsWith("/api/v1/staff/cny-topups/2") && method === "PATCH") {
        if (rejectNextPatch) {
          return jsonResponse(
            {
              title: "Conflict",
              status: 409,
              code: "CNY_TOPUP_LOCKED",
              detail: "A China order was saved after this top-up.",
            },
            409,
          );
        }
        const body = JSON.parse(typeof init?.body === "string" ? init.body : "{}") as {
          toppedUpOn: string;
          usdAmount: string;
          cnyAmount: string;
          note: string | null;
        };
        expect(body).toEqual({
          toppedUpOn: "2026-12-21",
          usdAmount: "400.00",
          cnyAmount: "2760.00",
          note: "Corrected amount",
        });
        summary = {
          balance: {
            cnyBalance: "6040.00",
            usdValue: "900.00",
            averageRate: "6.711111",
          },
          items: [
            {
              ...summary.items[0],
              usdAmount: "400.00",
              cnyAmount: "2760.00",
              rate: "6.900000",
              note: "Corrected amount",
            },
            summary.items[1],
          ],
        };
        return jsonResponse(summary.items[0], 200);
      }
      return jsonResponse({ title: "Not found", status: 404, code: "NOT_FOUND" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    mounted = renderTopupsPage();
    await mounted.mount();

    // Locked top-up (20 Dec 2026) has no edit button, shows a red lock icon with title and sr-only
    // label, and clicking its row does not open the edit dialog.
    expect(
      mounted.container.querySelector('button[aria-label="Edit top-up from 20 Dec 2026"]'),
    ).toBeNull();
    const lockWrapper = mounted.container.querySelector(
      '[title="Locked: a China order was saved after this top-up"]',
    );
    expect(lockWrapper).not.toBeNull();
    expect(lockWrapper?.textContent).toContain("Locked");
    expect(lockWrapper?.querySelector("svg")?.getAttribute("class")).toContain("text-danger");

    const tableRows = mounted.container.querySelectorAll("tbody tr");
    await act(async () => {
      (tableRows[1] as HTMLTableRowElement | undefined)?.click();
    });
    await flushUi();
    expect(document.getElementById("cny-topup-usd")).toBeNull();

    // Editable top-up (21 Dec 2026) opens pre-filled Edit dialog from its date button.
    const editButton = mounted.container.querySelector(
      'button[aria-label="Edit top-up from 21 Dec 2026"]',
    ) as HTMLButtonElement | null;
    expect(editButton).not.toBeNull();

    await act(async () => {
      editButton!.click();
    });
    await flushUi();

    const usdInput = document.getElementById("cny-topup-usd") as HTMLInputElement;
    const cnyInput = document.getElementById("cny-topup-cny") as HTMLInputElement;
    const noteInput = document.getElementById("cny-topup-note") as HTMLTextAreaElement;
    expect(usdInput.value).toBe("300.00");
    expect(cnyInput.value).toBe("2070.00");

    // First try fails with 409 CNY_TOPUP_LOCKED and shows friendly message from problem-messages.
    rejectNextPatch = true;
    await act(async () => {
      setInputValue(usdInput, "400.00");
      setInputValue(cnyInput, "2760.00");
      setInputValue(noteInput, "Corrected amount");
    });

    const saveButton = Array.from(document.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Save changes"),
    );
    expect(saveButton).toBeTruthy();

    await act(async () => {
      saveButton!.click();
    });
    await flushUi();

    expect(document.body.textContent).toContain("This top-up can't be edited anymore.");

    // Retry succeeds and updates the displayed balance and note.
    rejectNextPatch = false;
    await act(async () => {
      saveButton!.click();
    });
    await flushUi();

    const text = mounted.container.textContent ?? "";
    expect(text).toContain("¥6,040.00");
    expect(text).toContain("$900.00");
    expect(text).toContain("6.711111");
    expect(text).toContain("Corrected amount");
  });
});
