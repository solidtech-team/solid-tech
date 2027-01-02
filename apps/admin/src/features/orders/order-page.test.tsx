import {
  getGetOrderPaymentsQueryKey,
  type OrderPayments,
  type OrderStatus,
  type Payment,
} from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const unpaid: OrderPayments = {
  orderId: 42,
  orderCode: "ST-261202-0042",
  orderStatus: "pending",
  paymentStatus: "unpaid",
  total: "15.05",
  paid: "0.00",
  leftToPay: "15.05",
  leftToPayKhr: "61800",
  exchangeRate: 4100,
  items: [],
};

const rielPayment: Payment = {
  id: 1,
  method: "cash",
  currency: "KHR",
  amount: "41000",
  exchangeRate: 4100,
  amountUsd: "10.00",
  receivedByName: "Sokha Chan",
  paidAt: "2025-12-02T07:22:00Z",
};

const partlyPaid: OrderPayments = {
  ...unpaid,
  orderStatus: "acknowledged",
  paymentStatus: "partially_paid",
  paid: "10.00",
  leftToPay: "5.05",
  leftToPayKhr: "20800",
  items: [rielPayment],
};

const paid: OrderPayments = {
  ...partlyPaid,
  orderStatus: "confirmed",
  paymentStatus: "paid",
  paid: "15.05",
  leftToPay: "0.00",
  leftToPayKhr: "0",
  items: [
    rielPayment,
    {
      id: 2,
      method: "aba",
      currency: "USD",
      amount: "5.05",
      exchangeRate: 4100,
      amountUsd: "5.05",
      receivedByName: null,
      paidAt: "2025-12-02T08:05:00Z",
    },
  ],
};

const notFound = () =>
  new Response(JSON.stringify({ title: "Not found", status: 404, code: "NOT_FOUND" }), {
    status: 404,
    headers: { "Content-Type": "application/problem+json" },
  });

/** Opens the app at `url`; `answer` stands in for the order's payments. */
async function openOrder(
  url: string,
  answer: () => OrderPayments | Response,
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } }),
) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const path = input instanceof Request ? input.url : String(input);
    const session = { id: 2, fullName: "Sok", username: "sok", role: "employee" };
    if (path.endsWith("/staff/session")) {
      return Response.json({ ...session, mustChangePassword: false });
    }
    asked.push(path);
    const reply = answer();
    return reply instanceof Response ? reply : Response.json(reply);
  });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  });
  await router.load();
  const container = document.body.appendChild(document.createElement("div"));
  await act(async () => {
    createRoot(container).render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
  });
  return { page: container.querySelector("main")!, asked };
}

const waitForText = (page: HTMLElement, text: string) =>
  act(() => vi.waitFor(() => expect(page.textContent).toContain(text)));

const badges = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>("[data-slot=badge]")].map((badge) => badge.textContent);

const payments = (page: HTMLElement) =>
  [...page.querySelectorAll("li")].map((row) =>
    [...row.querySelectorAll("p, [data-slot=price]")].map((part) => part.textContent),
  );

const amounts = (page: HTMLElement) =>
  [...page.querySelectorAll("dl > div")].map((row) =>
    [...row.children].map((part) => part.textContent),
  );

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
    const retry = [...page.querySelectorAll("button")].find((b) => b.textContent === "Try again")!;
    await act(async () => retry.click());
    await waitForText(page, "ST-261202-0042");

    expect(page.textContent).not.toContain("Couldn't reach Solid Tech.");
  });
});
