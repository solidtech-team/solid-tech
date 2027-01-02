import { getGetOrderPaymentsQueryKey, type OrderStatus } from "@solid-tech/api-client";
import { QueryClient } from "@tanstack/react-query";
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
} from "@/features/orders/test-app";

const notFound = () => problem(404, "NOT_FOUND");

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("OrderPage", () => {
  test("an unpaid order shows its total, no payments and everything left to pay", async () => {
    const { page, asked } = await openOrder("/orders/42", () => unpaid);
    await waitForText(page, "ST-261202-0042");

    expect(asked).toEqual(["/api/v1/staff/orders/42/payments"]);
    expect(page.querySelector("header")?.textContent).toBe("ST-261202-0042PendingTotal$15.05");
    expect(badges(page)).toEqual(["Pending", "Unpaid"]);
    expect(page.textContent).toContain("No payments yet.");
    expect(amounts(page)).toEqual([
      ["Paid", "$0.00"],
      ["Left to pay", "$15.05"],
      ["In KHR", "61,800៛"],
    ]);
    expect(page.textContent).toContain(
      "At 4,100 riel per dollar, the rate when the order was saved",
    );
  });

  test("a partly paid order shows the riel handed over, its rate and who recorded it", async () => {
    const { page } = await openOrder("/orders/42", () => partlyPaid);
    await waitForText(page, "Partly paid");

    expect(payments(page)).toEqual([
      ["Cash", "2 Dec 2025 14:22 · Sokha Chan", "41,000៛ at 4,100", "$10.00"],
    ]);
    expect(page.textContent).not.toContain("No payments yet.");
    expect(amounts(page)).toEqual([
      ["Paid", "$10.00"],
      ["Left to pay", "$5.05"],
      ["In KHR", "20,800៛"],
    ]);
  });

  test("a paid order lists every payment in order and asks for no riel", async () => {
    const { page } = await openOrder("/orders/42", () => paid);
    await waitForText(page, "Left to pay");

    expect(badges(page)).toEqual(["Confirmed", "Paid"]);
    expect(payments(page)).toEqual([
      ["Cash", "2 Dec 2025 14:22 · Sokha Chan", "41,000៛ at 4,100", "$10.00"],
      ["ABA", "2 Dec 2025 15:05", "$5.05"],
    ]);
    expect(amounts(page)).toEqual([
      ["Paid", "$15.05"],
      ["Left to pay", "$0.00"],
    ]);
    expect(page.textContent).not.toContain("riel per dollar");
  });

  test.each<[OrderStatus, string]>([
    ["completed", "Completed"],
    ["cancelled", "Cancelled"],
    ["expired", "Expired"],
  ])("an order that is %s says so", async (orderStatus, label) => {
    const { page } = await openOrder("/orders/42", () => ({ ...unpaid, orderStatus }));
    await waitForText(page, "ST-261202-0042");

    expect(badges(page)).toEqual([label, "Unpaid"]);
  });

  test("a cancelled order keeps its payments, but not an amount left to pay", async () => {
    const { page } = await openOrder("/orders/42", () => ({
      ...partlyPaid,
      orderStatus: "cancelled",
      acceptsPayments: false,
    }));
    await waitForText(page, "Partly paid");

    expect(payments(page)).toHaveLength(1);
    expect(amounts(page)).toEqual([["Paid", "$10.00"]]);
    expect(page.textContent).not.toContain("riel per dollar");
  });

  test("an expired order keeps its amount left, and says to reactivate it first", async () => {
    const { page } = await openOrder("/orders/42", () => ({
      ...unpaid,
      orderStatus: "expired",
      acceptsPayments: false,
    }));
    await waitForText(page, "Reactivate the order first, then record the payment.");

    expect(amounts(page)).toEqual([
      ["Paid", "$0.00"],
      ["Left to pay", "$15.05"],
      ["In KHR", "61,800៛"],
    ]);
    expect(page.textContent).toContain("riel per dollar");
  });

  test("reads the payments again when opened, because someone else may have recorded one", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000 } } });
    queryClient.setQueryData(getGetOrderPaymentsQueryKey(42), unpaid);

    const { page } = await openOrder("/orders/42", () => partlyPaid, queryClient);

    await waitForText(page, "Partly paid");
  });

  test("an unknown order says so, and asks the API only once", async () => {
    const { page, asked } = await openOrder("/orders/99", notFound);
    await waitForText(page, "We can’t find that order.");

    expect(asked).toHaveLength(1);
    expect(page.textContent).not.toContain("Try again");
  });

  test.each(["/orders/ST-261202-0042", "/orders/0", "/orders/1.5"])(
    "%s is no order's address, so the API isn't asked",
    async (url) => {
      const { page, asked } = await openOrder(url, notFound);
      await waitForText(page, "We can’t find that order.");

      expect(asked).toEqual([]);
      const links = [...page.querySelectorAll("a")].map((a) => [
        a.textContent,
        a.getAttribute("href"),
      ]);
      expect(links).toEqual([
        ["Orders", "/orders"],
        ["Go to orders", "/orders"],
      ]);
    },
  );

  test("offline, it says so and loads the order on Try again", async () => {
    let isOnline = false;
    const { page } = await openOrder("/orders/42", () => {
      if (!isOnline) throw new TypeError("Failed to fetch");
      return unpaid;
    });
    await waitForText(page, "Couldn't reach Solid Tech.");

    isOnline = true;
    await act(async () => findButton(page, "Try again")!.click());
    await waitForText(page, "ST-261202-0042");

    expect(page.textContent).not.toContain("Couldn't reach Solid Tech.");
  });
});
