import type { OrderPayments, Payment } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vite-plus/test";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export const unpaid: OrderPayments = {
  orderId: 42,
  orderCode: "ST-261202-0042",
  orderStatus: "pending",
  paymentStatus: "unpaid",
  total: "15.05",
  paid: "0.00",
  leftToPay: "15.05",
  leftToPayKhr: "61800",
  exchangeRate: 4100,
  acceptsPayments: true,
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

export const partlyPaid: OrderPayments = {
  ...unpaid,
  orderStatus: "acknowledged",
  paymentStatus: "partially_paid",
  paid: "10.00",
  leftToPay: "5.05",
  leftToPayKhr: "20800",
  items: [rielPayment],
};

export const paid: OrderPayments = {
  ...partlyPaid,
  orderStatus: "confirmed",
  paymentStatus: "paid",
  paid: "15.05",
  leftToPay: "0.00",
  leftToPayKhr: "0",
  acceptsPayments: false,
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

/** An error answer, as the API sends it. */
export const problem = (status: number, code: string, more: object = {}) =>
  new Response(JSON.stringify({ title: code, status, code, ...more }), {
    status,
    headers: { "Content-Type": "application/problem+json" },
  });

export interface ApiRequest {
  method: string;
  body: unknown;
}

/** Opens the app at `url`; `answer` stands in for the order's payments and for saving one. */
export async function openOrder(
  url: string,
  answer: (request: ApiRequest) => OrderPayments | Response | Promise<OrderPayments | Response>,
  queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } }),
) {
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = input instanceof Request ? input.url : String(input);
    const session = { id: 2, fullName: "Sok", username: "sok", role: "employee" };
    if (path.endsWith("/staff/session")) {
      return Response.json({ ...session, mustChangePassword: false });
    }
    asked.push(path);
    const reply = await answer({
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    });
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
  return { page: container.querySelector("main")!, asked, queryClient, router };
}

export const waitForText = (page: HTMLElement, text: string) =>
  act(() => vi.waitFor(() => expect(page.textContent).toContain(text)));

export const badges = (page: HTMLElement) =>
  [...page.querySelectorAll<HTMLElement>("[data-slot=badge]")].map((badge) => badge.textContent);

export const payments = (page: HTMLElement) =>
  [...page.querySelectorAll("li")].map((row) =>
    [...row.querySelectorAll("p, [data-slot=price]")].map((part) => part.textContent),
  );

export const amounts = (within: HTMLElement) =>
  [...within.querySelectorAll("dl > div")].map((row) =>
    [...row.children].map((part) => part.textContent),
  );

export const findButton = (within: HTMLElement, name: string) =>
  [...within.querySelectorAll("button")].find((button) => button.textContent === name);
