import type { StockItem } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { openApp, problem, waitForText } from "@/features/inventory/test-app";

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
    const { container, router } = await openApp("/stock?q=mouse&show=reserved&page=1", ({ path }) =>
      path === "/api/v1/staff/stock/42"
        ? mouse
        : { items: [mouse], page: 1, size: 20, totalItems: 21, totalPages: 2 },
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

    await act(async () => link(container, "Back to stock").click());
    await waitForText(container, "21 variants with units reserved matching “mouse”.");

    expect(router.state.location.search).toEqual({ q: "mouse", show: "reserved", page: 1 });
  });

  test("an archived variant says so and has no available number", async () => {
    const { container } = await openApp("/stock/42", () => ({ ...mouse, isActive: false }));

    await waitForText(container, "Smallwolf Mouse");

    expect(container.querySelector("header")?.textContent).toContain("Archived");
    expect(tiles(container)).toHaveLength(2);
  });

  test.each(["/stock/42", "/stock/mouse"])("%s says when there is no such variant", async (url) => {
    const { container } = await openApp(url, () => problem(404, "NOT_FOUND"));

    await waitForText(container, "We can’t find that variant.");

    expect(link(container, "Go to stock").getAttribute("href")).toBe("/stock");
  });
});
