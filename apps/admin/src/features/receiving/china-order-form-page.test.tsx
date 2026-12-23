import type {
  AdminVariantSearchPage,
  ChinaOrderDetail,
  CnyTopupListResponse,
  ProductLinkList,
} from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ChinaOrderForm } from "@/features/receiving/china-order-form";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const variantsPage: AdminVariantSearchPage = {
  items: [
    {
      variantId: 10,
      productId: 1,
      productName: "Smallwolf Mouse",
      variantLabel: "Black",
      price: "25.00",
      avgCost: "10.00",
      availableStock: 5,
      isActive: true,
    },
  ],
  page: 0,
  size: 12,
  totalItems: 1,
  totalPages: 1,
};

const productLinks: ProductLinkList = {
  items: [
    {
      id: 77,
      productId: 1,
      variantId: null,
      platform: "pinduoduo",
      url: "https://mobile.yangkeduo.com/goods.html?goods_id=123",
      isCurrent: true,
      replacedAt: null,
      replacedBy: null,
      replacedByName: null,
      replacedReason: null,
      createdBy: 1,
      createdByName: "Chanthy Admin",
      createdAt: "2026-12-20T08:00:00Z",
    },
  ],
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": status >= 400 ? "application/problem+json" : "application/json",
    },
  });
}

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

function setInputValue(input: HTMLInputElement | HTMLSelectElement, value: string) {
  const proto =
    input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("ChinaOrderForm", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.body.innerHTML = "";
  });

  test("shows current balance, offers inline Add top-up on 409 insufficient balance, and saves after topping up", async () => {
    let balanceState: CnyTopupListResponse = {
      balance: { cnyBalance: "100.00", usdValue: "15.24", averageRate: "6.561680" },
      items: [],
    };
    let toppedUp = false;
    const createdPayloads: unknown[] = [];

    globalThis.fetch = vi.fn(async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const method = init?.method ?? "GET";

      if (url.includes("/api/v1/staff/cny-topups") && method === "GET") {
        return jsonResponse(balanceState);
      }
      if (url.includes("/api/v1/staff/cny-topups") && method === "POST") {
        toppedUp = true;
        balanceState = {
          balance: { cnyBalance: "2170.00", usdValue: "315.24", averageRate: "6.883644" },
          items: [],
        };
        return jsonResponse(
          {
            id: 2,
            toppedUpOn: "2026-12-23",
            usdAmount: "300.00",
            cnyAmount: "2070.00",
            rate: "6.900000",
            note: null,
            editable: true,
            createdBy: 1,
            createdByName: "Chanthy Admin",
            createdAt: "2026-12-23T08:00:00Z",
          },
          201,
        );
      }
      if (url.includes("/api/v1/staff/admin/variants/search")) {
        return jsonResponse(variantsPage);
      }
      if (url.includes("/api/v1/staff/products/1/links")) {
        return jsonResponse(productLinks);
      }
      if (url.includes("/api/v1/staff/china-orders") && method === "POST") {
        createdPayloads.push(JSON.parse(String(init?.body)));
        if (!toppedUp) {
          return jsonResponse(
            { status: 409, code: "INSUFFICIENT_CNY_BALANCE", detail: "Not enough" },
            409,
          );
        }
        return jsonResponse(
          {
            id: 99,
            platform: "pinduoduo",
            platformOrderNo: "261223-123456",
            status: "ordered",
            orderedOn: "2026-12-23",
            cnyPerUsd: "6.883644",
            subtotalCny: "1000.00",
            chinaShippingCny: null,
            totalCny: "1000.00",
            totalUsd: "145.27",
            note: null,
            editable: true,
            cancellable: true,
            items: [],
            trackingNumbers: [],
            createdBy: 1,
            createdByName: "Chanthy Admin",
            createdAt: "2026-12-23T08:05:00Z",
          } satisfies ChinaOrderDetail,
          201,
        );
      }
      return jsonResponse({ status: 404, code: "NOT_FOUND" }, 404);
    }) as typeof fetch;

    const onSaved = vi.fn();
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <ChinaOrderForm onSaved={onSaved} onCancel={() => {}} />
        </QueryClientProvider>,
      );
    });
    await flushUi();

    expect(container.textContent).toContain("¥100.00");

    // Pick variant, order number, quantity, unit price, link
    const variantBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Smallwolf Mouse"),
    );
    expect(variantBtn).toBeDefined();
    act(() => variantBtn!.click());
    await flushUi();

    setInputValue(
      container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!,
      "261223-123456",
    );
    setInputValue(
      container.querySelector<HTMLInputElement>("#china-order-items-0-quantity")!,
      "10",
    );
    setInputValue(
      container.querySelector<HTMLInputElement>("#china-order-items-0-unitPriceCny")!,
      "100.00",
    );
    setInputValue(
      container.querySelector<HTMLSelectElement>("#china-order-items-0-productLinkId")!,
      "77",
    );

    // First submit fails with 409 INSUFFICIENT_CNY_BALANCE and offers Add top-up inside ErrorSummary.
    const submitBtn = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save order",
    );
    act(() => submitBtn!.click());
    await flushUi();

    expect(container.textContent).toContain("Not enough CNY balance.");
    const alertBox = container.querySelector('[data-slot="error-summary"]');
    expect(alertBox?.textContent).toContain("Add top-up");

    // Open Add top-up from the alert without losing typed form lines.
    const topupBtn = Array.from(alertBox!.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Add top-up"),
    );
    act(() => topupBtn!.click());
    await flushUi();

    setInputValue(document.querySelector<HTMLInputElement>("#cny-topup-usd")!, "300.00");
    setInputValue(document.querySelector<HTMLInputElement>("#cny-topup-cny")!, "2070.00");
    const saveTopupBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Save top-up",
    );
    act(() => saveTopupBtn!.click());
    await flushUi();

    expect(container.textContent).toContain("¥2,170.00");
    // Order number and line values are preserved!
    expect(container.querySelector<HTMLInputElement>("#china-order-platformOrderNo")!.value).toBe(
      "261223-123456",
    );

    // Second submit succeeds.
    act(() => submitBtn!.click());
    await flushUi();

    expect(onSaved).toHaveBeenCalledWith(99);
    expect(createdPayloads).toHaveLength(2);
    expect(createdPayloads[1]).toMatchObject({
      platform: "pinduoduo",
      platformOrderNo: "261223-123456",
      items: [{ variantId: 10, productLinkId: 77, quantity: 10, unitPriceCny: "100.00" }],
    });

    act(() => root.unmount());
    container.remove();
  });
});
