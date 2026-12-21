import type { StockItem, StockMovement } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { button, movementPage, openApp, problem, waitForText } from "@/features/inventory/test-app";

const mouse: StockItem = {
  variantId: 42,
  productId: 7,
  productName: "Smallwolf Mouse",
  variantLabel: "Black",
  thumbnailUrl: null,
  onHand: 14,
  reserved: 1,
  available: 13,
  isActive: true,
};

const correction: StockMovement = {
  id: 9,
  quantityChange: -1,
  stockAfter: 13,
  reason: "count_correction",
  note: "1 missing",
  createdByName: "Sok",
  createdAt: "2025-12-01T06:05:00Z",
};

function link(container: HTMLElement, name: string): HTMLAnchorElement {
  const found = [...container.querySelectorAll("a")].find((el) => el.textContent === name);
  if (!found) throw new Error(`No link "${name}"`);
  return found;
}

const tiles = (container: HTMLElement) =>
  [...container.querySelectorAll("dl > div")].map((tile) => tile.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("VariantStockPage", () => {
  test("opens from a list row and goes back to the same search, filter and page", async () => {
    const { container, router } = await openApp(
      "/stock?q=mouse&show=reserved&page=1",
      ({ path }) => {
        if (path === "/api/v1/staff/stock/42") return mouse;
        if (path === "/api/v1/staff/stock/42/movements") {
          return movementPage([correction], { totalItems: 21, totalPages: 2 });
        }
        return { items: [mouse], page: 1, size: 20, totalItems: 21, totalPages: 2 };
      },
    );
    await waitForText(container, "Smallwolf Mouse");

    await act(async () => container.querySelector<HTMLElement>("tbody td:last-child")?.click());
    await waitForText(container, "Units in the shop");

    expect(router.state.location.pathname).toBe("/stock/42");
    expect(tiles(container)).toEqual([
      "On hand14Units in the shop",
      "Reserved1Held for website orders",
      "Available13Can be sold now",
    ]);

    // Paging the history doesn't lose the way back.
    await waitForText(container, "1–1 of 21 movements");
    await act(async () => button(container, "Next").click());
    expect(router.state.location.search).toEqual({ page: 1 });

    await act(async () => link(container, "Back to stock").click());
    await waitForText(container, "21 variants with units reserved matching “mouse”.");

    expect(router.state.location.search).toEqual({ q: "mouse", show: "reserved", page: 1 });
  });

  test("a page past the end of the movements links back to the first one", async () => {
    const { container, router } = await openApp("/stock/42?page=9", ({ path, params }) =>
      path.endsWith("/movements")
        ? movementPage(params.get("page") === "9" ? [] : [correction], {
            page: Number(params.get("page")),
            totalItems: 1,
          })
        : mouse,
    );
    await waitForText(container, "Nothing on this page.");

    await act(async () => button(container, "Go to first page").click());
    await waitForText(container, "1 movement");

    expect(router.state.location.search).toEqual({});
    expect(document.activeElement?.textContent).toBe("Movements");
  });

  test("an archived variant says so and has no available number", async () => {
    const { container } = await openApp("/stock/42", ({ path }) =>
      path.endsWith("/movements") ? movementPage([]) : { ...mouse, isActive: false },
    );

    await waitForText(container, "Smallwolf Mouse");

    expect(container.querySelector("header")?.textContent).toContain("Archived");
    expect(tiles(container)).toHaveLength(2);
  });

  test("shows what changed the stock, and System when nobody did", async () => {
    const { container } = await openApp("/stock/42", ({ path }) =>
      path.endsWith("/movements")
        ? movementPage([
            correction,
            {
              ...correction,
              id: 8,
              quantityChange: 14,
              stockAfter: 14,
              reason: "received",
              note: null,
              createdByName: null,
            },
          ])
        : mouse,
    );
    await waitForText(container, "Count correction");

    // The name is there twice: under the date up to 1279px, in its own column from there.
    const rows = [...container.querySelectorAll("tbody tr")].map((row) =>
      [...row.querySelectorAll("td")].map((cell) => cell.textContent),
    );
    expect(rows).toEqual([
      ["1 Dec 2025 13:05Sok", "Count correction", "1 missing", "Sok", "−1", "13"],
      ["1 Dec 2025 13:05System", "Received", "", "System", "+14", "14"],
    ]);
  });

  test("a variant whose stock never changed says so", async () => {
    const { container } = await openApp("/stock/42", ({ path }) =>
      path.endsWith("/movements") ? movementPage([]) : mouse,
    );

    await waitForText(container, "No changes yet.");
  });

  test.each(["/stock/42", "/stock/mouse"])("%s says when there is no such variant", async (url) => {
    const { container } = await openApp(url, () => problem(404, "NOT_FOUND"));

    await waitForText(container, "We can’t find that variant.");

    expect(link(container, "Go to stock").getAttribute("href")).toBe("/stock");
  });
});
