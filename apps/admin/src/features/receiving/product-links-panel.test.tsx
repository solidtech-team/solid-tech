import type { ProductDetail, ProductLink } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ProductLinksPanel } from "@/features/receiving/product-links-panel";
import { StaffSessionContext } from "@/lib/staff-session";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const sampleProduct: ProductDetail = {
  id: 1,
  categoryId: 2,
  categoryName: "Gaming mice",
  name: "Smallwolf Mouse",
  slug: "smallwolf-mouse",
  description: "Wireless gaming mouse.",
  warrantyDays: 180,
  flatDeliveryFee: null,
  isActive: true,
  options: [],
  photos: [],
  variants: [
    { id: 10, price: "25.00", stockOnHand: 4, isActive: true, optionValues: [], photoIds: [] },
  ],
  archivedVariants: [],
};

const sampleLinks: ProductLink[] = [
  {
    id: 11,
    productId: 1,
    variantId: 10,
    platform: "alibaba_1688",
    url: "https://detail.1688.com/offer/678901234567.html",
    isCurrent: true,
    replacedAt: null,
    replacedBy: null,
    replacedByName: null,
    replacedReason: null,
    createdBy: 1,
    createdByName: "Chanthy Admin",
    createdAt: "2026-11-28T05:00:00Z",
  },
  {
    id: 10,
    productId: 1,
    variantId: null,
    platform: "taobao",
    url: "https://item.taobao.com/item.htm?id=741234567890",
    isCurrent: false,
    replacedAt: "2026-11-28T08:00:00Z",
    replacedBy: 2,
    replacedByName: "Sothcheat",
    replacedReason: "out of stock",
    createdBy: 1,
    createdByName: "Chanthy Admin",
    createdAt: "2026-11-20T05:00:00Z",
  },
];

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function flushUi() {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

function renderPanel(role: "admin" | "employee") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);

  return {
    container,
    queryClient,
    async mount() {
      await act(async () => {
        root.render(
          <QueryClientProvider client={queryClient}>
            <StaffSessionContext
              value={{
                id: 1,
                fullName: role === "admin" ? "Chanthy Admin" : "Sophea Staff",
                username: role === "admin" ? "chanthy" : "sophea",
                role,
                mustChangePassword: false,
              }}
            >
              <ProductLinksPanel productId={1} />
            </StaffSessionContext>
          </QueryClientProvider>,
        );
      });
      await flushUi();
    },
    async unmount() {
      await act(async () => {
        root.unmount();
      });
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T05:00:00Z") });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ProductLinksPanel", () => {
  test("renders Where we buy it with captions, stripped https display, 200-char reason, and Make current again", async () => {
    const longReason =
      `Switched supplier because ${"price went up and shipping slowed ".repeat(5)}end!`.slice(
        0,
        200,
      );
    expect(longReason.length).toBe(200);

    let links: ProductLink[] = [
      {
        id: 11,
        productId: 1,
        variantId: 10,
        platform: "alibaba_1688",
        url: "https://detail.1688.com/offer/678901234567.html",
        isCurrent: true,
        replacedAt: null,
        replacedBy: null,
        replacedByName: null,
        replacedReason: null,
        createdBy: 1,
        createdByName: "Chanthy Admin",
        // 27 Nov 18:30Z is 28 Nov 01:30 in Asia/Phnom_Penh (UTC+7)
        createdAt: "2026-11-27T18:30:00Z",
      },
      {
        id: 10,
        productId: 1,
        variantId: null,
        platform: "taobao",
        url: "https://item.taobao.com/item.htm?id=741234567890",
        isCurrent: false,
        replacedAt: "2025-11-28T08:00:00Z",
        replacedBy: 2,
        replacedByName: "Sothcheat",
        replacedReason: longReason,
        createdBy: 1,
        createdByName: "Chanthy Admin",
        createdAt: "2025-11-20T05:00:00Z",
      },
    ];

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: links }));
      }
      if (
        url.endsWith("/api/v1/staff/products/1/links/10/make-current") &&
        init?.method === "POST"
      ) {
        links = links.map((item) =>
          item.id === 10
            ? {
                ...item,
                isCurrent: true,
                replacedAt: null,
                replacedBy: null,
                replacedByName: null,
                replacedReason: null,
              }
            : item,
        );
        return Promise.resolve(jsonResponse(links[1]));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    expect(view.container.textContent).toContain("Where we buy it");
    expect(view.container.textContent).not.toContain("1 current, 1 not current");
    expect(view.container.textContent).toContain(
      "Links save as soon as you add them. Pinduoduo, Taobao or 1688. When you switch stores, add the new link and mark the old one not current. Only admins see links.",
    );

    expect(view.container.textContent).toContain(
      "Default variant ($25.00) only · added by Chanthy Admin on 28 Nov",
    );
    expect(view.container.textContent).toContain(
      `All variants · replaced by Sothcheat on 28 Nov 2025: ${longReason}`,
    );

    const anchors = [...view.container.querySelectorAll("a")];
    expect(anchors.map((a) => a.getAttribute("href"))).toEqual([
      "https://detail.1688.com/offer/678901234567.html",
      "https://item.taobao.com/item.htm?id=741234567890",
    ]);
    expect(anchors.map((a) => a.textContent)).toEqual([
      "detail.1688.com/offer/678901234567.html",
      "item.taobao.com/item.htm?id=741234567890",
    ]);

    const markButton = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mark the 1688 link not current"]',
    );
    expect(markButton?.textContent).toContain("Mark not current");

    const makeCurrentButton = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Make the Taobao link current again"]',
    );
    expect(makeCurrentButton?.textContent).toContain("Make current again");

    await act(async () => {
      makeCurrentButton?.click();
    });
    await flushUi();

    expect(
      view.container.querySelector('button[aria-label="Make the Taobao link current again"]'),
    ).toBeNull();
    expect(
      view.container.querySelector('button[aria-label="Mark the Taobao link not current"]'),
    ).not.toBeNull();
    expect(view.container.textContent).toContain(
      "All variants · added by Chanthy Admin on 20 Nov 2025",
    );

    await view.unmount();
  });

  test("Add link dialog has no Note field, validates link length, and shows duplicate errors under Link", async () => {
    let nextPostCode: "PRODUCT_LINK_EXISTS" | "PRODUCT_LINK_EXISTS_NOT_CURRENT" =
      "PRODUCT_LINK_EXISTS";

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links") && init?.method === "POST") {
        return Promise.resolve(
          jsonResponse(
            {
              type: "about:blank",
              title: "Conflict",
              status: 409,
              code: nextPostCode,
              detail: "Duplicate link",
            },
            409,
          ),
        );
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: [] }));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    const addButton = [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add link"),
    );
    await act(async () => {
      addButton?.click();
    });
    await flushUi();

    const dialog = document.querySelector('[data-slot="dialog-content"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain("Add link");
    expect(dialog?.textContent).toContain("Platform");
    expect(dialog?.textContent).toContain("Link");
    expect(dialog?.textContent).toContain("Variants");
    expect(dialog?.textContent).toContain("All variants");
    expect(dialog?.textContent).not.toContain("Note");
    expect(document.querySelector("#product-link-note")).toBeNull();

    const urlInput = document.querySelector<HTMLInputElement>("#product-link-url");
    expect(urlInput).not.toBeNull();

    const tooLong = `https://item.taobao.com/item.htm?id=${"1".repeat(1000)}`;
    await act(async () => {
      if (urlInput != null) {
        Reflect.set(HTMLInputElement.prototype, "value", tooLong, urlInput);
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
        urlInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    const submitButton = dialog?.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitButton?.textContent).toContain("Add link");

    await act(async () => {
      submitButton?.click();
    });
    await flushUi();

    expect(dialog?.textContent).toContain("Enter a link of up to 1,000 characters.");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

    // Select Taobao and enter a duplicate current link
    const taobaoRadio = [
      ...(dialog?.querySelectorAll<HTMLButtonElement>('[role="radio"]') ?? []),
    ].find((btn) => btn.textContent === "Taobao");
    const duplicateUrl = "https://item.taobao.com/item.htm?id=741234567890";
    await act(async () => {
      taobaoRadio?.click();
      if (urlInput != null) {
        Reflect.set(HTMLInputElement.prototype, "value", duplicateUrl, urlInput);
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
        urlInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    await act(async () => {
      submitButton?.click();
    });
    await flushUi();

    const urlField = urlInput?.closest('[data-slot="field"]');
    expect(urlField?.textContent).toContain("This product already has this link.");
    expect(urlField?.textContent).not.toContain("Make current again");
    expect(urlInput?.value).toBe(duplicateUrl);
    expect(taobaoRadio?.getAttribute("aria-checked")).toBe("true");

    // Duplicate of a not-current link shows title + description under Link
    nextPostCode = "PRODUCT_LINK_EXISTS_NOT_CURRENT";
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();

    expect(urlField?.textContent).toContain(
      "This product already has this link. It's not current, so use Make current again on it instead.",
    );
    expect(urlInput?.value).toBe(duplicateUrl);
    expect(taobaoRadio?.getAttribute("aria-checked")).toBe("true");

    await view.unmount();
  });

  test("does not render or fetch product links for an employee", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("employee");
    await view.mount();

    expect(view.container.textContent).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();

    await view.unmount();
  });

  test("keeps the Add link form open with typed URL and keeps links listed when a background refetch fails", async () => {
    let failNext = false;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (failNext) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: sampleLinks }));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    const addButton = [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add link"),
    );
    await act(async () => {
      addButton?.click();
    });
    await flushUi();

    const urlInput = document.querySelector<HTMLInputElement>("#product-link-url");
    expect(urlInput).not.toBeNull();

    const draftUrl = "https://mobile.yangkeduo.com/goods.html?goods_id=999888";
    await act(async () => {
      if (urlInput != null) {
        Reflect.set(HTMLInputElement.prototype, "value", draftUrl, urlInput);
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
        urlInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    failNext = true;
    await act(async () => {
      await view.queryClient.refetchQueries();
    });
    await flushUi();

    const stillOpenInput = document.querySelector<HTMLInputElement>("#product-link-url");
    expect(stillOpenInput).not.toBeNull();
    expect(stillOpenInput?.value).toBe(draftUrl);
    expect(view.container.textContent).toContain("detail.1688.com/offer/678901234567.html");
    expect(view.container.textContent).toContain("item.taobao.com/item.htm?id=741234567890");

    await view.unmount();
  });

  test("Mark not current dialog validates reason, sends trimmed reason, updates caption, and stays open on failure", async () => {
    let links = [...sampleLinks];
    let failSave = true;
    const sentBodies: unknown[] = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return jsonResponse(sampleProduct);
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return jsonResponse({ items: links });
      }
      if (
        url.endsWith("/api/v1/staff/products/1/links/11/mark-not-current") &&
        init?.method === "POST"
      ) {
        const body = typeof init.body === "string" ? JSON.parse(init.body) : null;
        sentBodies.push(body);
        if (failSave) {
          return jsonResponse(
            {
              type: "about:blank",
              title: "Internal error",
              status: 500,
              code: "INTERNAL_ERROR",
            },
            500,
          );
        }
        links = links.map((item) =>
          item.id === 11
            ? {
                ...item,
                isCurrent: false,
                replacedAt: "2026-11-29T05:00:00Z",
                replacedBy: 1,
                replacedByName: "Chanthy Admin",
                replacedReason: body.reason,
              }
            : item,
        );
        return jsonResponse(links[0]);
      }
      return jsonResponse({ code: "NOT_FOUND" }, 404);
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    const markButton = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mark the 1688 link not current"]',
    );
    expect(markButton).not.toBeNull();

    await act(async () => {
      markButton?.click();
    });
    await flushUi();

    const dialog = document.querySelector('[data-slot="dialog-content"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.className).not.toContain("sm:max-w-130");
    expect(dialog?.textContent).toContain("Mark this link not current");
    expect(dialog?.textContent).toContain("1688");
    expect(dialog?.textContent).toContain("detail.1688.com/offer/678901234567.html");

    const dialogAnchor = dialog?.querySelector("a");
    expect(dialogAnchor).not.toBeNull();
    expect(dialogAnchor?.getAttribute("href")).toBe(
      "https://detail.1688.com/offer/678901234567.html",
    );
    expect(dialogAnchor?.getAttribute("target")).toBe("_blank");
    expect(dialogAnchor?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(dialogAnchor?.textContent).toBe("detail.1688.com/offer/678901234567.html");
    expect(dialog?.textContent).toContain(
      "Default variant ($25.00) only · added by Chanthy Admin on 28 Nov",
    );
    expect(dialog?.textContent).toContain(
      "Required. Shown under the link with your name and the date.",
    );

    const reasonField = dialog?.querySelector<HTMLTextAreaElement | HTMLInputElement>(
      "#mark-link-not-current-reason",
    );
    expect(reasonField).not.toBeNull();
    expect(document.activeElement).toBe(reasonField);
    expect(reasonField?.getAttribute("placeholder")).toBe("Like out of stock or price up");

    const setReason = async (value: string) => {
      await act(async () => {
        if (reasonField instanceof HTMLTextAreaElement) {
          Reflect.set(HTMLTextAreaElement.prototype, "value", value, reasonField);
        } else if (reasonField instanceof HTMLInputElement) {
          Reflect.set(HTMLInputElement.prototype, "value", value, reasonField);
        }
        reasonField?.dispatchEvent(new Event("input", { bubbles: true }));
        reasonField?.dispatchEvent(new Event("change", { bubbles: true }));
      });
    };

    const submitButton = dialog?.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitButton?.textContent).toContain("Mark not current");

    // Empty reason
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();
    expect(sentBodies).toHaveLength(0);
    expect(reasonField?.getAttribute("aria-invalid")).toBe("true");

    // Blank reason
    await setReason("   ");
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();
    expect(sentBodies).toHaveLength(0);
    expect(reasonField?.getAttribute("aria-invalid")).toBe("true");

    // 201-char reason
    await setReason("a".repeat(201));
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();
    expect(sentBodies).toHaveLength(0);
    expect(reasonField?.getAttribute("aria-invalid")).toBe("true");

    // Valid reason, first save fails -> dialog stays open with typed reason
    await setReason("  Store raised the price  ");
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();

    expect(sentBodies).toEqual([{ reason: "Store raised the price" }]);
    expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();
    expect(reasonField?.value).toBe("  Store raised the price  ");
    expect(dialog?.textContent).toContain("Something went wrong");

    // Retry succeeds -> dialog closes and caption updates
    failSave = false;
    await act(async () => {
      submitButton?.click();
    });
    await flushUi();

    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
    expect(view.container.textContent).toContain(
      "Default variant ($25.00) only · replaced by Chanthy Admin on 29 Nov: Store raised the price",
    );

    await view.unmount();
  });

  test("ignores Escape while saving in both dialogs so a slow failure stays visible", async () => {
    let resolveAdd!: (response: Response) => void;
    let resolveMark!: (response: Response) => void;

    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links") && init?.method === "POST") {
        return new Promise<Response>((resolve) => {
          resolveAdd = resolve;
        });
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: sampleLinks }));
      }
      if (
        url.endsWith("/api/v1/staff/products/1/links/11/mark-not-current") &&
        init?.method === "POST"
      ) {
        return new Promise<Response>((resolve) => {
          resolveMark = resolve;
        });
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    // 1. Add link dialog
    const addButton = [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add link"),
    );
    await act(async () => {
      addButton?.click();
    });
    await flushUi();

    const urlInput = document.querySelector<HTMLInputElement>("#product-link-url");
    await act(async () => {
      if (urlInput != null) {
        Reflect.set(
          HTMLInputElement.prototype,
          "value",
          "https://item.taobao.com/item.htm?id=555",
          urlInput,
        );
        urlInput.dispatchEvent(new Event("input", { bubbles: true }));
        urlInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    const addSubmit = document.querySelector<HTMLButtonElement>(
      '[data-slot="dialog-content"] button[type="submit"]',
    );
    await act(async () => {
      addSubmit?.click();
    });
    await flushUi();

    // Press Escape while Add link save is pending
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flushUi();

    // Now the slow save fails
    await act(async () => {
      resolveAdd(
        jsonResponse(
          { type: "about:blank", title: "Internal error", status: 500, code: "INTERNAL_ERROR" },
          500,
        ),
      );
    });
    await flushUi();

    const addDialog = document.querySelector('[data-slot="dialog-content"]');
    expect(addDialog).not.toBeNull();
    expect(addDialog?.textContent).toContain("Something went wrong");

    // Close Add link dialog now that save settled
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flushUi();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();

    // 2. Mark not current dialog
    const markButton = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mark the 1688 link not current"]',
    );
    await act(async () => {
      markButton?.click();
    });
    await flushUi();

    const reasonInput = document.querySelector<HTMLTextAreaElement>(
      "#mark-link-not-current-reason",
    );
    await act(async () => {
      if (reasonInput != null) {
        Reflect.set(HTMLTextAreaElement.prototype, "value", "Out of stock", reasonInput);
        reasonInput.dispatchEvent(new Event("input", { bubbles: true }));
        reasonInput.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });

    const markSubmit = document.querySelector<HTMLButtonElement>(
      '[data-slot="dialog-content"] button[type="submit"]',
    );
    await act(async () => {
      markSubmit?.click();
    });
    await flushUi();

    // Press Escape while Mark not current save is pending
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await flushUi();

    await act(async () => {
      resolveMark(
        jsonResponse(
          { type: "about:blank", title: "Internal error", status: 500, code: "INTERNAL_ERROR" },
          500,
        ),
      );
    });
    await flushUi();

    const markDialog = document.querySelector('[data-slot="dialog-content"]');
    expect(markDialog).not.toBeNull();
    expect(markDialog?.textContent).toContain("Something went wrong");

    await view.unmount();
  });

  test("cancelling Mark not current and reopening the same link clears the typed reason", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: sampleLinks }));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    const markButton = view.container.querySelector<HTMLButtonElement>(
      'button[aria-label="Mark the 1688 link not current"]',
    );
    await act(async () => {
      markButton?.click();
    });
    await flushUi();

    const firstReason = document.querySelector<HTMLTextAreaElement>(
      "#mark-link-not-current-reason",
    );
    expect(firstReason).not.toBeNull();
    await act(async () => {
      if (firstReason != null) {
        Reflect.set(HTMLTextAreaElement.prototype, "value", "Draft reason to discard", firstReason);
        firstReason.dispatchEvent(new Event("input", { bubbles: true }));
        firstReason.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    expect(firstReason?.value).toBe("Draft reason to discard");

    const cancelButton = [
      ...document.querySelectorAll<HTMLButtonElement>('[data-slot="dialog-content"] button'),
    ].find((button) => button.textContent?.trim() === "Cancel");
    await act(async () => {
      cancelButton?.click();
    });
    await flushUi();
    expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();

    // Reopen the exact same link -> Reason field must be empty
    await act(async () => {
      markButton?.click();
    });
    await flushUi();

    const reopenedReason = document.querySelector<HTMLTextAreaElement>(
      "#mark-link-not-current-reason",
    );
    expect(reopenedReason).not.toBeNull();
    expect(reopenedReason?.value).toBe("");

    await view.unmount();
  });

  test("shows joined option values for optioned variants and Removed variant only for archived variants", async () => {
    const optionedProduct: ProductDetail = {
      ...sampleProduct,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [{ id: 101, value: "Black", position: 0 }],
        },
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [{ id: 201, value: "1m", position: 0 }],
        },
      ],
      variants: [
        {
          id: 20,
          price: "12.00",
          stockOnHand: 5,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [],
        },
        {
          id: 21,
          price: "15.00",
          stockOnHand: 3,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [],
        },
      ],
    };

    const optionedLinks: ProductLink[] = [
      {
        id: 31,
        productId: 1,
        variantId: 20,
        platform: "taobao",
        url: "https://item.taobao.com/item.htm?id=111",
        isCurrent: true,
        replacedAt: null,
        replacedBy: null,
        replacedByName: null,
        replacedReason: null,
        createdBy: 1,
        createdByName: "Sothcheat",
        createdAt: "2026-11-28T05:00:00Z",
      },
      {
        id: 32,
        productId: 1,
        variantId: 999,
        platform: "pinduoduo",
        url: "https://mobile.yangkeduo.com/goods.html?goods_id=222",
        isCurrent: true,
        replacedAt: null,
        replacedBy: null,
        replacedByName: null,
        replacedReason: null,
        createdBy: 1,
        createdByName: "Sothcheat",
        createdAt: "2026-11-28T05:00:00Z",
      },
    ];

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(optionedProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: optionedLinks }));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    expect(view.container.textContent).toContain(
      "Black / 1m ($12.00) only · added by Sothcheat on 28 Nov",
    );
    expect(view.container.textContent).toContain(
      "Removed variant only · added by Sothcheat on 28 Nov",
    );

    const addButton = [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Add link"),
    );
    await act(async () => {
      addButton?.click();
    });
    await flushUi();

    const variantSelect = document.querySelector<HTMLSelectElement>("#product-link-variant");
    const optionTexts = [...(variantSelect?.querySelectorAll("option") ?? [])].map(
      (opt) => opt.textContent,
    );
    expect(optionTexts).toEqual(["All variants", "Black / 1m ($12.00)", "Black / 2m ($15.00)"]);

    await view.unmount();
  });
});
