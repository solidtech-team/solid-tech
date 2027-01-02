import { getGetOrderPaymentsQueryKey, type OrderPayments } from "@solid-tech/api-client";
import { act } from "react";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import {
  amounts,
  badges,
  findButton,
  openOrder,
  paid,
  partlyPaid,
  payments,
  problem,
  unpaid,
  waitForText,
  type ApiRequest,
} from "@/features/orders/test-app";

const dialog = () => document.querySelector<HTMLElement>("[role=dialog]")!;
const amountInput = () => dialog().querySelector<HTMLInputElement>("input[inputmode=decimal]")!;
const press = (name: string) => act(async () => findButton(dialog(), name)!.click());
const save = () => press("Save payment");
const waitUntilClosed = () =>
  act(() => vi.waitFor(() => expect(document.querySelector("[role=dialog]")).toBeNull()));

async function typeAmount(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(
      amountInput(),
      value,
    );
    amountInput().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

/** Opens the order and its payment form; `record` answers the POST, `order` every GET. */
async function openDialog(
  record: (request: ApiRequest) => OrderPayments | Response | Promise<OrderPayments | Response>,
  order: () => OrderPayments = () => unpaid,
) {
  const opened = await openOrder("/orders/42", (request) =>
    request.method === "POST" ? record(request) : order(),
  );
  await waitForText(opened.page, "ST-261202-0042");
  await act(async () => findButton(opened.page, "Record payment")!.click());
  await waitForText(document.body, "KHQR scans");
  return opened;
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("RecordPaymentDialog", () => {
  test("starts with ABA, USD and everything that is left", async () => {
    await openDialog(() => paid);

    const chosen = [...dialog().querySelectorAll("[aria-checked=true]")].map(
      (el) => el.textContent,
    );
    expect(chosen).toEqual(["ABA", "USD"]);
    expect(amountInput().value).toBe("15.05");
    expect(amounts(dialog())).toEqual([
      ["Left to pay", "$15.05"],
      ["In KHR", "61,800៛"],
    ]);
  });

  test.each([
    ["ABA", "USD", "15.05"],
    ["Cash", "USD", "15.05"],
    ["ABA", "KHR", "61800"],
    ["Cash", "KHR", "61800"],
  ])("%s in %s saves the suggested %s", async (method, currency, amount) => {
    const sent: unknown[] = [];
    await openDialog(({ body }) => {
      sent.push(body);
      return paid;
    });

    await press(method);
    await press(currency);
    expect(amountInput().value).toBe(amount);
    await save();
    await waitUntilClosed();

    expect(sent).toEqual([
      { method: method.toLowerCase(), currency, amount, leftToPaySeen: "15.05" },
    ]);
  });

  test("shows the saved payment at once, and no button when nothing is left", async () => {
    // The page can't load again, so what it shows is the answer to the save.
    let isOnline = true;
    const { page } = await openDialog(
      () => {
        isOnline = false;
        return paid;
      },
      () => {
        if (!isOnline) throw new TypeError("Failed to fetch");
        return unpaid;
      },
    );

    await save();
    await waitUntilClosed();
    await waitForText(page, "Confirmed");

    expect(badges(page)).toEqual(["Confirmed", "Paid"]);
    expect(payments(page)).toHaveLength(2);
    expect(findButton(page, "Record payment")).toBeUndefined();
    expect(page.querySelector("[role=status]")?.textContent).toBe(
      "Payment saved. $0.00 left to pay.",
    );
  });

  test("an older answer that arrives after the save doesn't hide the new payment", async () => {
    let answerLate!: (order: OrderPayments) => void;
    let isLate = false;
    const { page, queryClient } = await openOrder("/orders/42", ({ method }) => {
      if (method === "POST") return partlyPaid;
      return isLate ? new Promise((resolve) => (answerLate = resolve)) : unpaid;
    });
    await waitForText(page, "ST-261202-0042");
    await act(async () => findButton(page, "Record payment")!.click());
    isLate = true;
    act(() => void queryClient.invalidateQueries());

    await save();
    await waitUntilClosed();
    await act(async () => answerLate(unpaid));
    await act(() => vi.waitFor(() => expect(queryClient.isFetching()).toBe(0)));

    // The page's own data: the screen follows it a moment later.
    expect(queryClient.getQueryData(getGetOrderPaymentsQueryKey(42))).toEqual(partlyPaid);
  });

  test("the filled-in amount follows the currency, and pressing it again keeps a typed one", async () => {
    await openDialog(() => paid);

    await typeAmount("10");
    await press("USD");
    expect(amountInput().value).toBe("10");

    await press("KHR");
    expect(amountInput().value).toBe("61800");

    await press("USD");
    expect(amountInput().value).toBe("15.05");
  });

  test("each hint shows only where it applies", async () => {
    await openDialog(() => paid);
    const aba = "Check that the money is in the account, not only the customer’s screenshot.";
    const cash = "Record what you keep, not the cash handed over.";
    const riel = "Rounded up to the nearest 100. Change it to what the customer actually paid.";
    const shown = () => [aba, cash, riel].filter((hint) => dialog().textContent!.includes(hint));

    expect(shown()).toEqual([aba]);
    await press("Cash");
    expect(shown()).toEqual([cash]);
    await press("KHR");
    expect(shown()).toEqual([cash, riel]);
    await press("ABA");
    expect(shown()).toEqual([aba, riel]);
  });

  test.each([
    ["", "Enter an amount."],
    ["61,800", "Enter digits only, with up to 2 decimal places."],
    ["5.005", "Enter digits only, with up to 2 decimal places."],
    ["-5", "Enter digits only, with up to 2 decimal places."],
    ["0.00", "Enter an amount above 0."],
  ])("the amount %j is not sent", async (amount, message) => {
    const record = vi.fn(() => paid);
    await openDialog(record);
    await typeAmount(amount);

    await save();

    expect(dialog().querySelector("[data-slot=field-error]")?.textContent).toBe(message);
    expect(record).not.toHaveBeenCalled();
  });

  test("two presses before the screen changes send one payment", async () => {
    let answer!: (order: OrderPayments) => void;
    const record = vi.fn(() => new Promise<OrderPayments>((resolve) => (answer = resolve)));
    await openDialog(record);

    await act(async () => {
      findButton(dialog(), "Save payment")!.click();
      findButton(dialog(), "Save payment")!.click();
    });
    await press("Saving…");

    expect(record).toHaveBeenCalledTimes(1);
    expect(findButton(dialog(), "Cancel")!.disabled).toBe(true);
    await press("Close");
    expect(dialog()).not.toBeNull();

    await act(async () => answer(paid));
    await waitUntilClosed();
    expect(record).toHaveBeenCalledTimes(1);
  });

  test.each([
    ["ORDER_NOT_PAYABLE", "This order doesn't take payments any more."],
    ["ORDER_HOLD_ENDED", "This order's hold has ended."],
    ["PAYMENT_AMOUNT_INVALID", "That riel amount can't be recorded."],
    ["PAYMENT_ABOVE_LEFT_TO_PAY", "That's more than is left to pay."],
  ])("%s keeps the form and the typed amount, and loads the page again", async (code, message) => {
    let current = unpaid;
    const { page } = await openDialog(
      () => {
        // The reload takes the button away, but not the message.
        current = { ...unpaid, orderStatus: "expired", acceptsPayments: false };
        return problem(409, code);
      },
      () => current,
    );
    await press("KHR");
    await typeAmount("70000");

    await save();
    await waitForText(dialog(), message);
    await waitForText(page, "Expired");

    expect(findButton(page, "Record payment")).toBeUndefined();
    expect(dialog().textContent).toContain(message);
    expect(amountInput().value).toBe("70000");
  });

  test("PAYMENTS_CHANGED closes the form on the new list, with its message beside it", async () => {
    let answerReload!: (order: OrderPayments) => void;
    let isRefused = false;
    const { page } = await openOrder("/orders/42", ({ method }) => {
      if (method === "POST") {
        isRefused = true;
        return problem(409, "PAYMENTS_CHANGED");
      }
      return isRefused ? new Promise((resolve) => (answerReload = resolve)) : unpaid;
    });
    await waitForText(page, "ST-261202-0042");
    await act(async () => findButton(page, "Record payment")!.click());

    await save();
    await act(() => vi.waitFor(() => expect(answerReload).toBeDefined()));
    // Until the list is new, closing would send the person to check the old one.
    expect(findButton(dialog(), "Saving…")).toBeDefined();
    expect(document.body.textContent).not.toContain("The payments changed in the meantime.");

    await act(async () => answerReload(partlyPaid));
    await waitUntilClosed();
    await waitForText(page, "Partly paid");
    expect(payments(page)).toHaveLength(1);

    const message = page.querySelector<HTMLElement>("[data-slot=error-summary]")!;
    expect(message.textContent).toContain("The payments changed in the meantime.");
    expect(message.compareDocumentPosition(page.querySelector("li")!)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await act(() =>
      vi.waitFor(() =>
        expect(document.activeElement?.getAttribute("aria-label")).toBe(
          "The payments changed in the meantime.",
        ),
      ),
    );
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  });

  test("the PAYMENTS_CHANGED message goes when the form opens again, or on another order", async () => {
    let current = unpaid;
    const { page, router, queryClient } = await openDialog(
      () => {
        current = partlyPaid;
        return problem(409, "PAYMENTS_CHANGED");
      },
      () => current,
    );
    const message = () => page.querySelector("[data-slot=error-summary]");
    await save();
    await waitUntilClosed();
    expect(message()).not.toBeNull();

    await act(async () => findButton(page, "Record payment")!.click());
    await waitForText(document.body, "KHQR scans");
    expect(message()).toBeNull();

    await save();
    await waitUntilClosed();
    expect(message()).not.toBeNull();
    current = { ...unpaid, orderId: 43, orderCode: "ST-261202-0043" };
    queryClient.setQueryData(getGetOrderPaymentsQueryKey(43), current);
    await act(() => router.navigate({ to: "/orders/$orderId", params: { orderId: "43" } }));
    await waitForText(page, "ST-261202-0043");
    expect(message()).toBeNull();
  });

  test("a wrong amount clears the message of the payment refused before it", async () => {
    await openDialog(() => problem(409, "PAYMENT_AMOUNT_INVALID"));
    await press("KHR");
    await typeAmount("100.50");
    await save();
    await waitForText(dialog(), "That riel amount can't be recorded.");

    await press("USD");
    await typeAmount("0");
    await save();

    await waitForText(dialog(), "Enter an amount above 0.");
    expect(dialog().textContent).not.toContain("That riel amount can't be recorded.");
  });

  test("a payment that arrives behind the open form doesn't change what it was opened for", async () => {
    let current = unpaid;
    const seen: unknown[] = [];
    const { page, queryClient } = await openDialog(
      ({ body }) => {
        seen.push((body as { leftToPaySeen: string }).leftToPaySeen);
        return problem(409, "PAYMENTS_CHANGED");
      },
      () => current,
    );

    current = partlyPaid;
    await act(() => queryClient.invalidateQueries({ queryKey: getGetOrderPaymentsQueryKey(42) }));
    await waitForText(page, "Partly paid");

    expect(amounts(dialog())[0]).toEqual(["Left to pay", "$15.05"]);
    expect(amountInput().value).toBe("15.05");
    await save();
    expect(seen).toEqual(["15.05"]);
  });

  test("a lost answer and a second save end with the payment recorded once", async () => {
    let current = unpaid;
    const { page } = await openDialog(
      ({ body }) => {
        // As the API does: it compares what the form saw with what is left now.
        if ((body as { leftToPaySeen: string }).leftToPaySeen !== current.leftToPay) {
          return problem(409, "PAYMENTS_CHANGED");
        }
        current = partlyPaid;
        throw new TypeError("Failed to fetch");
      },
      () => current,
    );
    await typeAmount("10.00");

    await save();
    await waitForText(dialog(), "Couldn't reach Solid Tech.");
    expect(amountInput().value).toBe("10.00");
    await waitForText(page, "Partly paid");

    await press("Try again");
    await waitUntilClosed();
    await waitForText(document.body, "The payments changed in the meantime.");
    expect(payments(page)).toHaveLength(1);
  });

  test("without a connection it says so instead of waiting", async () => {
    await openDialog(() => {
      throw new TypeError("Failed to fetch");
    });
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await act(async () => window.dispatchEvent(new Event("offline")));

    try {
      await save();
      await waitForText(dialog(), "Couldn't reach Solid Tech.");
    } finally {
      vi.restoreAllMocks();
      await act(async () => window.dispatchEvent(new Event("online")));
    }
  });

  test("a field the API refuses shows its message and a link to it", async () => {
    await openDialog(() =>
      problem(400, "VALIDATION_FAILED", {
        errors: [{ field: "amount", message: "Enter an amount above 0." }],
      }),
    );

    await save();

    expect(dialog().querySelector("[data-slot=field-error]")?.textContent).toBe(
      "Enter an amount above 0.",
    );
    expect(dialog().querySelector("a")?.getAttribute("href")).toBe("#payment-amount");
  });

  test.each<[string, OrderPayments]>([
    ["paid", paid],
    ["expired", { ...unpaid, orderStatus: "expired", acceptsPayments: false }],
    ["completed", { ...unpaid, orderStatus: "completed", acceptsPayments: false }],
    ["cancelled", { ...unpaid, orderStatus: "cancelled", acceptsPayments: false }],
  ])("a %s order has no Record payment button", async (_, order) => {
    const { page } = await openOrder("/orders/42", () => order);
    await waitForText(page, "ST-261202-0042");

    expect(findButton(page, "Record payment")).toBeUndefined();
  });
});
