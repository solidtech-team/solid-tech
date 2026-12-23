import type { ManualStockChange, ManualStockChangePage } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { openApp, waitForText, type ApiRequest } from "@/features/inventory/test-app";

const damaged: ManualStockChange = {
  variantId: 42,
  productName: "Smallwolf Mouse",
  variantLabel: "Black",
  thumbnailUrl: null,
  isActive: true,
  movement: {
    id: 10,
    quantityChange: -1,
    stockAfter: 13,
    reason: "damaged",
    note: "Cracked in the box",
    createdByName: "Dara",
    createdAt: "2025-12-01T06:05:00Z",
  },
};

function changesPage(
  items: ManualStockChange[],
  more: Partial<ManualStockChangePage> = {},
): ManualStockChangePage {
  return {
    items,
    page: 0,
    size: 20,
    totalItems: items.length,
    totalPages: 1,
    recentCount: items.length,
    ...more,
  };
}

const emptyStock = { items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 };

/** Answers the manual changes with `changes`, and every stock list with no variants. */
const answer =
  (changes: (params: URLSearchParams) => ManualStockChangePage) => (request: ApiRequest) =>
    request.path === "/api/v1/staff/admin/stock/manual-changes"
      ? changes(request.params)
      : emptyStock;

const tabs = (container: HTMLElement) =>
  [...container.querySelectorAll("nav[aria-label='Stock pages'] a")].map((tab) => tab.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ManualChangesPage", () => {
  test("lists each change with its variant, reason, note and person, linked to the variant", async () => {
    const { container } = await openApp(
      "/stock/manual-changes",
      answer(() => changesPage([damaged])),
      { role: "admin" },
    );

    await waitForText(container, "Smallwolf Mouse");

    const cells = [...container.querySelectorAll("tbody td")].map((cell) => cell.textContent);
    expect(cells).toEqual([
      "Smallwolf MouseBlack",
      "1 Dec 2025 13:05DaraDamaged",
      "Damaged",
      "Cracked in the box",
      "Dara",
      "−1",
      "13",
    ]);
    expect(container.querySelector("tbody a")?.getAttribute("href")).toBe("/stock/42");
    expect(tabs(container)).toEqual(["Stock", "Manual changes1"]);
    expect(
      container.querySelector("nav[aria-label='Stock pages'] [aria-current=page]")?.textContent,
    ).toBe("Manual changes1");
  });

  test("asks the API for the page in the address", async () => {
    const asked: (string | null)[] = [];
    const { container } = await openApp(
      "/stock/manual-changes?page=2",
      answer((params) => {
        // The tab's count asks for one row; the list asks for a page.
        if (params.get("size") !== "1") asked.push(params.get("page"));
        return changesPage([damaged], { page: 2, totalItems: 41, totalPages: 3 });
      }),
      { role: "admin" },
    );

    await waitForText(container, "Smallwolf Mouse");

    expect(asked).toEqual(["2"]);
  });

  test("says what will appear when nothing was changed by hand yet", async () => {
    const { container } = await openApp(
      "/stock/manual-changes",
      answer(() => changesPage([])),
      { role: "admin" },
    );

    await waitForText(container, "No manual changes yet");

    expect(container.textContent).toContain("Count corrections, damaged units and gifts");
  });

  test("an employee sees no tabs and can't open the manual changes", async () => {
    const asked: string[] = [];
    const record = (request: ApiRequest) => {
      asked.push(request.path);
      return answer(() => changesPage([damaged]))(request);
    };
    const stock = await openApp("/stock", record);
    await waitForText(stock.container, "Stock");
    expect(tabs(stock.container)).toEqual([]);
    document.body.innerHTML = "";

    const { container } = await openApp("/stock/manual-changes", record);
    await act(() =>
      vi.waitFor(() => expect(container.textContent).toContain("Manual changes is for admins")),
    );

    expect(container.textContent).not.toContain("Smallwolf Mouse");
    expect(asked).not.toContain("/api/v1/staff/admin/stock/manual-changes");
  });
});

describe("the count on the Manual changes tab", () => {
  const manualChangesTab = (container: HTMLElement) =>
    container.querySelector<HTMLAnchorElement>("a[href='/stock/manual-changes']")!;

  test("shows an admin how many changes were made in the last 7 days, on both Stock pages", async () => {
    for (const url of ["/stock", "/stock/manual-changes"]) {
      const { container } = await openApp(
        url,
        answer(() => changesPage([damaged], { totalItems: 9, recentCount: 3 })),
        { role: "admin" },
      );
      await act(() =>
        vi.waitFor(() => expect(manualChangesTab(container).textContent).toBe("Manual changes3")),
      );

      expect(manualChangesTab(container).getAttribute("aria-label")).toBe(
        "Manual changes, 3 in the last 7 days",
      );
      document.body.innerHTML = "";
    }
  });

  test("the list says what the count means", async () => {
    const { container } = await openApp(
      "/stock/manual-changes",
      answer(() => changesPage([damaged], { totalItems: 9, recentCount: 3 })),
      { role: "admin" },
    );

    await waitForText(container, "3 in the last 7 days");
  });

  test("has no count when nothing was changed by hand in the last 7 days", async () => {
    const asked: string[] = [];
    const { container } = await openApp(
      "/stock",
      (request) => {
        asked.push(request.path);
        return answer(() => changesPage([damaged], { recentCount: 0 }))(request);
      },
      { role: "admin" },
    );

    await act(() =>
      vi.waitFor(() => expect(asked).toContain("/api/v1/staff/admin/stock/manual-changes")),
    );
    await waitForText(container, "No variants yet");

    expect(manualChangesTab(container).textContent).toBe("Manual changes");
    expect(manualChangesTab(container).getAttribute("aria-label")).toBeNull();
  });
});
