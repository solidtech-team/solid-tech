import type { StockItem, StockMovement } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
  button,
  dialog,
  dialogNote,
  dialogResult,
  movementPage,
  openApp,
  pressInDialog,
  problem,
  typeNote,
  waitForText,
  type ApiRequest,
} from "@/features/inventory/test-app";

const mouse: StockItem = {
  variantId: 42,
  productId: 7,
  productName: "Smallwolf Mouse",
  variantLabel: "Black",
  thumbnailUrl: null,
  onHand: 3,
  reserved: 1,
  available: 2,
  isActive: true,
};

const damaged: StockMovement = {
  id: 10,
  quantityChange: -1,
  stockAfter: 2,
  reason: "damaged",
  note: "Cracked",
  createdByName: "Sok",
  createdAt: "2026-12-23T06:05:00Z",
};

/** Opens the mouse's stock page as an admin; `save` answers the POST. */
async function openStockPage(save: (request: ApiRequest) => unknown, item = () => mouse) {
  const { container } = await openApp(
    "/stock/42",
    (request) => {
      if (request.method === "POST") return save(request);
      return request.path.endsWith("/movements") ? movementPage([]) : item();
    },
    { role: "admin" },
  );
  await waitForText(container, "Units in the shop");
  return container;
}

async function openRemovalDialog(save: (request: ApiRequest) => unknown, item = () => mouse) {
  const container = await openStockPage(save, item);
  await act(async () => button(container, "Record damage or gift").click());
  await waitForText(document.body, "How many");
  return container;
}

const saveButton = () =>
  [...dialog().querySelectorAll<HTMLButtonElement>("button[type=submit]")].at(0)!;
const isSaveOff = () => saveButton().getAttribute("aria-disabled") === "true";
const save = () => act(async () => saveButton().click());
const choose = (label: string) =>
  act(async () => button(dialog().querySelector("[role=radiogroup]")!, label).click());

/**
 * An API with its own stock of the mouse that saves the first removal and loses its answer.
 * `failNextLookup` makes the next request for the movements fail the same way.
 */
function lostFirstAnswer() {
  let onHand = mouse.onHand;
  let posts = 0;
  let lookupFails = false;
  const movements: StockMovement[] = [];
  const answer = (request: ApiRequest) => {
    if (request.method === "POST") {
      posts += 1;
      const { onHandSeen } = request.body as { onHandSeen: number };
      if (onHandSeen !== onHand) return problem(409, "STOCK_CHANGED");
      onHand -= 1;
      const movement = { ...damaged, id: 10 + posts, stockAfter: onHand };
      movements.unshift(movement);
      if (posts === 1) throw new TypeError("Failed to fetch");
      return movement;
    }
    if (request.path.endsWith("/movements")) {
      if (lookupFails) {
        lookupFails = false;
        throw new TypeError("Failed to fetch");
      }
      return movementPage(movements);
    }
    return { ...mouse, onHand, available: onHand - mouse.reserved };
  };
  return {
    answer,
    state: () => ({ onHand, posts }),
    failNextLookup: () => {
      lookupFails = true;
    },
    lookupFailed: () => !lookupFails,
  };
}

async function openAndLoseTheFirstAnswer(api: ReturnType<typeof lostFirstAnswer>) {
  const { container } = await openApp("/stock/42", api.answer, { role: "admin" });
  await waitForText(container, "Units in the shop");
  await act(async () => button(container, "Record damage or gift").click());
  await waitForText(document.body, "How many");
  await typeNote("Cracked");
  await save();
  await waitForText(document.body, "Couldn't reach Solid Tech.");
  return container;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("RemovalDialog", () => {
  test("an employee has no button for it", async () => {
    const { container } = await openApp("/stock/42", ({ path }) =>
      path.endsWith("/movements") ? movementPage([]) : mouse,
    );
    await waitForText(container, "Units in the shop");

    expect(container.textContent).not.toContain("Record damage or gift");
  });

  test("saves a damaged unit with the number it was made against and the note", async () => {
    const requests: ApiRequest[] = [];
    const container = await openRemovalDialog((request) => {
      requests.push(request);
      return damaged;
    });
    expect(dialogResult()).toBe("Stock goes from 3 to 2 1 fewer");
    await typeNote("  Cracked  ");

    await save();
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(requests.map(({ path, body }) => [path, body])).toEqual([
      [
        "/api/v1/staff/stock/42/removals",
        { reason: "damaged", quantity: 1, onHandSeen: 3, note: "Cracked" },
      ],
    ]);
    expect(container.querySelector("[role=status]")?.textContent).toBe(
      "Damaged saved. Stock on hand is now 2.",
    );
  });

  test("a damaged unit may take reserved units, after a warning", async () => {
    await openRemovalDialog(() => damaged);

    await pressInDialog("One more");
    await pressInDialog("One more");

    expect(dialogResult()).toBe("Stock goes from 3 to 0 3 fewer");
    expect(dialog().textContent).toContain("That takes units that are reserved.");
    expect(isSaveOff()).toBe(false);
    expect(saveButton().textContent).toBe("Take 3 out of stock");

    await pressInDialog("One more");
    expect(dialogResult()).toBe("There are only 3 on hand.");
    expect(isSaveOff()).toBe(true);
  });

  test("a gift can only use available units", async () => {
    const answer = vi.fn(() => damaged);
    await openRemovalDialog(answer);
    await choose("Gift");
    await typeNote("Giveaway");

    await pressInDialog("One more");
    expect(isSaveOff()).toBe(false);
    await pressInDialog("One more");

    expect(dialogResult()).toBe("Only 2 can be given. The rest are reserved.");
    expect(isSaveOff()).toBe(true);
    await save();
    expect(answer).not.toHaveBeenCalled();
  });

  test("a note is required", async () => {
    const answer = vi.fn(() => damaged);
    await openRemovalDialog(answer);

    await save();

    await waitForText(document.body, "Enter what happened.");
    expect(answer).not.toHaveBeenCalled();
  });

  test("when too few are left now, it shows the new numbers and keeps the note", async () => {
    let current = mouse;
    await openRemovalDialog(
      () => {
        current = { ...mouse, reserved: 3, available: 0 };
        return problem(409, "INSUFFICIENT_STOCK");
      },
      () => current,
    );
    await choose("Gift");
    await typeNote("Giveaway");

    await save();
    await waitForText(document.body, "Not enough stock.");

    expect(dialogResult()).toBe("Nothing is available. Every unit is reserved.");
    expect(dialogNote().value).toBe("Giveaway");
    // Nothing it was on was switched off, so the focus stays where it was.
    expect(dialog().contains(document.activeElement)).toBe(true);
  });

  test("a save whose answer was lost isn't sent again: it was saved", async () => {
    const api = lostFirstAnswer();
    const container = await openAndLoseTheFirstAnswer(api);

    await act(async () => button(dialog(), "Try again").click());
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(api.state()).toEqual({ onHand: 2, posts: 1 });
    expect(container.querySelector("[role=status]")?.textContent).toBe(
      "Damaged saved. Stock on hand is now 2.",
    );
  });

  test("a lost answer is still checked when looking it up fails too", async () => {
    const api = lostFirstAnswer();
    const container = await openAndLoseTheFirstAnswer(api);
    // The page refreshes behind the dialog once the answer is lost.
    await waitForText(container, "1 movement");
    api.failNextLookup();

    await act(async () => button(dialog(), "Try again").click());
    // The lookup failed: the dialog says so again, with nothing sent.
    await act(() => vi.waitFor(() => expect(api.lookupFailed()).toBe(true)));
    await waitForText(document.body, "Couldn't reach Solid Tech.");
    expect(api.state().posts).toBe(1);
    await act(async () => button(dialog(), "Try again").click());
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(api.state()).toEqual({ onHand: 2, posts: 1 });
  });

  test("a lost answer is still checked after Cancel, and the page shows the real number", async () => {
    const api = lostFirstAnswer();
    const container = await openAndLoseTheFirstAnswer(api);

    await act(async () => button(dialog(), "Cancel").click());
    await waitForText(container, "Damaged");
    await act(async () => button(container, "Record damage or gift").click());
    await waitForText(document.body, "How many");
    expect(dialogResult()).toBe("Stock goes from 2 to 1 1 fewer");
    await typeNote("Cracked");
    await save();
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(api.state()).toEqual({ onHand: 2, posts: 1 });
  });

  test("after a lost answer and Cancel, a different change is sent as a new one", async () => {
    const api = lostFirstAnswer();
    const container = await openAndLoseTheFirstAnswer(api);

    await act(async () => button(dialog(), "Cancel").click());
    await waitForText(container, "Damaged");
    await act(async () => button(container, "Record damage or gift").click());
    await waitForText(document.body, "How many");
    await choose("Gift");
    await typeNote("Given to a regular customer");
    await save();
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

    expect(api.state()).toEqual({ onHand: 1, posts: 2 });
  });

  test("a lost save edited in the same dialog isn't sent: the person is told it was saved", async () => {
    const api = lostFirstAnswer();
    await openAndLoseTheFirstAnswer(api);

    await typeNote("Cracked in the box");
    await save();
    await waitForText(document.body, "Your earlier change was saved.");

    expect(api.state()).toEqual({ onHand: 2, posts: 1 });
    expect(dialog().textContent).toContain("Damaged: 1 taken out of stock.");
    expect(dialogResult()).toBe("Stock goes from 2 to 1 1 fewer");
    expect(dialogNote().value).toBe("Cracked in the box");

    // Saving now is a second change, made against the new number.
    await save();
    await act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));
    expect(api.state()).toEqual({ onHand: 1, posts: 2 });
  });

  test("after a lost answer, a change made by someone else still asks to check the new number", async () => {
    let posts = 0;
    let current = mouse;
    await openRemovalDialog(
      () => {
        posts += 1;
        if (posts === 1) throw new TypeError("Failed to fetch");
        current = { ...mouse, onHand: 5, available: 4 };
        return problem(409, "STOCK_CHANGED");
      },
      () => current,
    );
    await typeNote("Cracked");

    await save();
    await waitForText(document.body, "Couldn't reach Solid Tech.");
    await act(async () => button(dialog(), "Try again").click());
    await waitForText(document.body, "The stock changed in the meantime.");

    expect(dialogResult()).toBe("Stock goes from 5 to 4 1 fewer");
    expect(dialogNote().value).toBe("Cracked");
  });
});
