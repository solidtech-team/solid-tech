import type { StockItem, StockPage } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { button, openApp, waitForText } from "@/features/inventory/test-app";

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

function stockPage(items: StockItem[], more: Partial<StockPage> = {}): StockPage {
  return { items, page: 0, size: 20, totalItems: items.length, totalPages: 1, ...more };
}

/** Opens the app at `url`; `answer` gets each stock request's search parameters. */
const openStock = (
  url: string,
  answer: (params: URLSearchParams) => StockPage | Promise<StockPage>,
) => openApp(url, ({ params }) => answer(params));

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("StockPage", () => {
  test("shows on hand, reserved and available for each variant", async () => {
    const { container } = await openStock("/stock", () => stockPage([mouse]));

    await waitForText(container, "Smallwolf Mouse");

    const cells = [...container.querySelectorAll("tbody td")].map((cell) => cell.textContent);
    expect(cells).toEqual(["Smallwolf MouseBlack", "None yet", "1", "14", "13"]);
    expect(container.querySelector("main li")?.textContent).toContain(
      "On hand 14 · Reserved 1 · Available 13",
    );
  });

  test("shows the last change of a variant whose stock changed", async () => {
    const { container } = await openStock("/stock", () =>
      stockPage([
        {
          ...mouse,
          lastChange: {
            id: 9,
            quantityChange: 20,
            stockAfter: 14,
            reason: "received",
            createdAt: "2025-12-01T06:05:00Z",
          },
        },
      ]),
    );

    await waitForText(container, "Smallwolf Mouse");

    expect(container.querySelector("tbody td:nth-child(2)")?.textContent).toBe(
      "Received+201 Dec 2025 13:05",
    );
  });

  test("a fully reserved variant is out of stock and still shows what is reserved", async () => {
    const { container } = await openStock("/stock", () =>
      stockPage([{ ...mouse, onHand: 2, reserved: 2, available: 0 }]),
    );

    await waitForText(container, "Smallwolf Mouse");

    const cells = [...container.querySelectorAll("tbody td")].map((cell) => cell.textContent);
    expect(cells.slice(-3)).toEqual(["2", "2", "Out of stock0"]);
    const stackedRow = container.querySelector("main li")?.textContent;
    expect(stackedRow).toContain("Out of stock");
    expect(stackedRow).toContain("On hand 2 · Reserved 2 · Available 0");
    expect(container.textContent).not.toContain("Archived, not for sale");
  });

  test("archived variants sit in their own section, with no available number", async () => {
    const { container } = await openStock("/stock", () =>
      stockPage([
        mouse,
        { ...mouse, variantId: 43, onHand: 3, reserved: 0, available: 3, isActive: false },
      ]),
    );

    await waitForText(container, "Smallwolf Mouse");

    const sections = [...container.querySelectorAll("tbody")];
    expect(sections).toHaveLength(2);
    expect(sections[1]?.querySelector("th")?.textContent).toBe("Archived, not for sale");
    const cells = [...sections[1]!.querySelectorAll("td")].map((cell) => cell.textContent);
    expect(cells).toEqual(["Smallwolf MouseBlack", "None yet", "0", "3", "Archived"]);
    const archivedRow = container.querySelector("main section li")?.textContent;
    expect(archivedRow).toContain("On hand 3");
    expect(archivedRow).not.toContain("Available");
  });

  test("a filter goes into the URL, keeps the search and starts at the first page", async () => {
    const { container, router } = await openStock("/stock?q=mouse&page=2", (params) =>
      stockPage([{ ...mouse, productName: `Showing ${params.get("show")}` }], {
        page: Number(params.get("page")),
        totalPages: 3,
        totalItems: 41,
      }),
    );
    await waitForText(container, "Showing all");

    await act(async () => button(container, "Out of stock").click());
    await waitForText(container, "Showing out");

    expect(router.state.location.search).toEqual({ q: "mouse", show: "out" });
    expect(button(container, "Out of stock").getAttribute("aria-pressed")).toBe("true");
    expect(button(container, "All").getAttribute("aria-pressed")).toBe("false");
  });

  test("while a filter loads, the old rows stay but not the old count", async () => {
    const { container } = await openStock("/stock", (params) =>
      params.get("show") === "out" ? new Promise(() => {}) : stockPage([mouse]),
    );
    await waitForText(container, "1 variant.");

    await act(async () => button(container, "Out of stock").click());

    expect(container.textContent).toContain("Smallwolf Mouse");
    expect(container.querySelector("[role=status]")?.textContent).toBe("Loading stock…");
  });

  test("while a filter loads, an empty list doesn't claim the new filter is empty", async () => {
    const { container } = await openStock("/stock?show=reserved", (params) =>
      params.get("show") === "reserved" ? stockPage([]) : new Promise(() => {}),
    );
    await waitForText(container, "Nothing is reserved");

    await act(async () => button(container, "Out of stock").click());

    expect(container.textContent).not.toContain("Nothing is out of stock");
    expect(container.textContent).toContain("Loading stock…");
  });

  test("a failed refresh keeps the list and says it may be out of date", async () => {
    let online = true;
    const { container, queryClient } = await openStock("/stock", () =>
      online ? stockPage([mouse]) : Promise.reject(new TypeError("Failed to fetch")),
    );
    await waitForText(container, "Smallwolf Mouse");

    online = false;
    await act(() => queryClient.refetchQueries());
    await waitForText(container, "What you see may be out of date.");
    expect(container.textContent).toContain("Smallwolf Mouse");
    expect(container.textContent).toContain("1 variant.");

    online = true;
    await act(async () => button(container, "Try again").click());
    await act(() =>
      vi.waitFor(() => expect(container.textContent).not.toContain("may be out of date")),
    );
    expect(container.textContent).toContain("Smallwolf Mouse");
  });

  test("Try again keeps the focus while it retries and can't be pressed twice", async () => {
    let requests = 0;
    let failRetry = () => {};
    const { container, queryClient } = await openStock("/stock", () => {
      requests++;
      if (requests === 1) return stockPage([mouse]);
      if (requests === 2) return Promise.reject(new TypeError("Failed to fetch"));
      return new Promise((_, reject) => {
        failRetry = () => reject(new TypeError("Failed to fetch"));
      });
    });
    await waitForText(container, "Smallwolf Mouse");
    await act(() => queryClient.refetchQueries());
    await waitForText(container, "Try again");

    const retry = button(container, "Try again");
    retry.focus();
    await act(async () => retry.click());
    await waitForText(container, "Trying again…");
    expect(document.activeElement).toBe(retry);
    expect(retry.disabled).toBe(false);
    expect(retry.getAttribute("aria-disabled")).toBe("true");

    await act(async () => retry.click());
    expect(requests).toBe(3);

    await act(async () => failRetry());
    await waitForText(container, "Try again");
    expect(document.activeElement).toBe(button(container, "Try again"));
  });

  test("a first load that fails shows only the error", async () => {
    const { container } = await openStock("/stock", () =>
      Promise.reject(new TypeError("Failed to fetch")),
    );

    await waitForText(container, "Try again");

    expect(container.textContent).not.toContain("may be out of date");
    expect(container.textContent).not.toContain("Loading stock…");
    expect(container.querySelector("table")).toBeNull();
  });

  test("pressing the selected filter again keeps it selected", async () => {
    const { container, router } = await openStock("/stock?show=reserved", () => stockPage([mouse]));
    await waitForText(container, "Smallwolf Mouse");

    await act(async () => button(container, "Reserved").click());

    expect(router.state.location.search).toEqual({ show: "reserved" });
    expect(button(container, "Reserved").getAttribute("aria-pressed")).toBe("true");
  });

  test("a search with no match can be cleared together with its filter", async () => {
    const { container, router } = await openStock("/stock?q=nothing&show=out", (params) =>
      stockPage(params.get("q") ? [] : [mouse]),
    );
    await waitForText(container, "No variants match “nothing”");

    await act(async () => button(container, "Clear search and filter").click());
    await waitForText(container, "Smallwolf Mouse");

    expect(router.state.location.search).toEqual({});
    expect(container.querySelector<HTMLInputElement>("input[type=search]")?.value).toBe("");
  });

  test("an empty filter says so and leads back to all variants", async () => {
    const { container } = await openStock("/stock?show=reserved", (params) =>
      stockPage(params.get("show") === "reserved" ? [] : [mouse]),
    );
    await waitForText(container, "Nothing is reserved");

    await act(async () => button(container, "Show all variants").click());

    await waitForText(container, "Smallwolf Mouse");
    // The button is gone, and a keyboard user isn't sent back to the top of the document.
    expect(document.activeElement).toBe(container.querySelector("h1"));
  });
});
