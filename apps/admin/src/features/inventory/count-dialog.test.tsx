import type { StockItem, StockMovement } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
  button,
  movementPage,
  openApp,
  problem,
  waitForText,
  type ApiRequest,
} from "@/features/inventory/test-app";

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
  createdAt: "2026-12-21T06:05:00Z",
};

/** Opens the mouse's stock page and its count dialog; `save` answers the POST. */
async function openCountDialog(save: (request: ApiRequest) => unknown, item = () => mouse) {
  const { container } = await openApp("/stock/42", (request) => {
    if (request.method === "POST") return save(request);
    return request.path.endsWith("/movements") ? movementPage([]) : item();
  });
  await waitForText(container, "Units in the shop");
  await act(async () => button(container, "Correct count").click());
  await waitForText(document.body, "In the system");
  return container;
}

const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;
/** The result row as a screen reader gives it: its parts in order. */
const result = () => {
  const parts = document.createTreeWalker(
    dialog().querySelector("[role=status]")!,
    NodeFilter.SHOW_TEXT,
  );
  const texts: string[] = [];
  while (parts.nextNode()) texts.push(parts.currentNode.textContent!.trim());
  return texts.filter(Boolean).join(" ");
};
const note = () => dialog().querySelector("textarea")!;

async function typeNote(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
      note(),
      value,
    );
    note().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const press = (name: string) =>
  act(async () => dialog().querySelector<HTMLButtonElement>(`[aria-label="${name}"]`)!.click());

/** Save stays focusable while it's off, so it says so with `aria-disabled`. */
const isSaveOff = () =>
  button(dialog(), "Save correction").getAttribute("aria-disabled") === "true";

const save = () => act(async () => button(dialog(), "Save correction").click());

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("CountDialog", () => {
  test("Save stays off until the count differs from the system", async () => {
    await openCountDialog(() => correction);

    expect(isSaveOff()).toBe(true);
    expect(result()).toBe("Same as the system, so there’s nothing to save.");

    await press("One fewer");
    expect(result()).toBe("Stock goes from 14 to 13 1 fewer");
    expect(isSaveOff()).toBe(false);

    await press("One more");
    expect(isSaveOff()).toBe(true);
  });

  test("pressing Save while it's off sends nothing", async () => {
    const answer = vi.fn(() => correction);
    await openCountDialog(answer);
    await typeNote("Same count");

    await save();

    expect(answer).not.toHaveBeenCalled();
  });

  test("keeps the focus while it saves, and sends the count only once", async () => {
    let refuse!: (answer: Response) => void;
    const answer = vi.fn(() => new Promise<Response>((resolve) => (refuse = resolve)));
    await openCountDialog(answer);
    await press("One fewer");
    await typeNote("1 missing");
    const saveButton = button(dialog(), "Save correction");
    saveButton.focus();

    await save();
    await act(async () => saveButton.click());

    expect(saveButton.textContent).toBe("Saving…");
    // A `disabled` control loses the focus in a real browser, so none of these may be.
    const controls = [saveButton, note(), dialog().querySelector("input[inputmode]")!];
    expect(controls.map((control) => control.matches(":disabled"))).toEqual([false, false, false]);
    expect(note().readOnly).toBe(true);

    await act(async () => refuse(problem(409, "STOCK_CHANGED")));
    await waitForText(document.body, "The stock changed while you were counting.");
    expect(document.activeElement).toBe(saveButton);
    expect(answer).toHaveBeenCalledTimes(1);
  });

  test("saves the count, the number it was made against and the note", async () => {
    const requests: ApiRequest[] = [];
    const container = await openCountDialog((request) => {
      requests.push(request);
      return correction;
    });
    await press("One fewer");
    await typeNote("  1 missing  ");

    await save();
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(requests.map(({ path, body }) => [path, body])).toEqual([
      [
        "/api/v1/staff/stock/42/count-corrections",
        { countedQuantity: 13, onHandSeen: 14, note: "1 missing" },
      ],
    ]);
    expect(container.querySelector("[role=status]")?.textContent).toBe(
      "Count saved. Stock on hand is now 13.",
    );
  });

  test("Enter in the note saves, and does nothing while the count is unchanged", async () => {
    const answer = vi.fn(() => correction);
    await openCountDialog(answer);
    await typeNote("1 missing");
    const pressEnter = (init?: KeyboardEventInit) =>
      act(async () =>
        note().dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init }),
        ),
      );

    await pressEnter();
    expect(answer).not.toHaveBeenCalled();

    await press("One fewer");
    await pressEnter({ shiftKey: true });
    expect(answer).not.toHaveBeenCalled();

    await pressEnter();
    await act(() => vi.waitFor(() => expect(answer).toHaveBeenCalledTimes(1)));
  });

  test("a note is required", async () => {
    const answer = vi.fn(() => correction);
    await openCountDialog(answer);
    await press("One fewer");

    await save();

    await waitForText(document.body, "Enter why the count is different.");
    expect(answer).not.toHaveBeenCalled();
  });

  test("when the stock changed, it keeps the count and note and shows the new number", async () => {
    let current = mouse;
    const seen: unknown[] = [];
    await openCountDialog(
      ({ body }) => {
        seen.push((body as { onHandSeen: number }).onHandSeen);
        if (seen.length > 1) return correction;
        current = { ...mouse, onHand: 15, available: 14 };
        return problem(409, "STOCK_CHANGED");
      },
      () => current,
    );
    await press("One fewer");
    await typeNote("1 missing");

    await save();
    await waitForText(document.body, "The stock changed while you were counting.");

    expect(result()).toBe("Stock goes from 15 to 13 2 fewer");
    expect(note().value).toBe("1 missing");

    await save();
    expect(seen).toEqual([14, 15]);
  });

  test("warns when the count is below what is reserved, and still saves", async () => {
    await openCountDialog(
      () => correction,
      () => ({ ...mouse, onHand: 2, reserved: 2, available: 0 }),
    );
    expect(dialog().textContent).not.toContain("fewer than the 2 reserved");

    await press("One fewer");

    expect(dialog().textContent).toContain("That’s fewer than the 2 reserved.");
    expect(isSaveOff()).toBe(false);
  });
});
