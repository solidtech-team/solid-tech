import type { ProductDetail, ProductLink } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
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
  variants: [{ id: 10, price: "25.00", stockOnHand: 4, isActive: true }],
};

const sampleLinks: ProductLink[] = [
  {
    id: 11,
    productId: 1,
    variantId: 10,
    platform: "alibaba_1688",
    url: "https://detail.1688.com/offer/678901234567.html",
    isCurrent: true,
    note: "Main factory link",
    createdBy: 1,
    createdAt: "2026-12-19T07:00:00Z",
  },
  {
    id: 10,
    productId: 1,
    variantId: null,
    platform: "taobao",
    url: "https://item.taobao.com/item.htm?id=741234567890",
    isCurrent: false,
    note: "Old store, price went up",
    createdBy: 1,
    createdAt: "2026-12-18T07:00:00Z",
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

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("ProductLinksPanel", () => {
  test("renders current and historical links with 1688 label and marks a link not current", async () => {
    let links = [...sampleLinks];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
      }
      if (url.endsWith("/api/v1/staff/products/1/links")) {
        return Promise.resolve(jsonResponse({ items: links }));
      }
      if (
        url.endsWith("/api/v1/staff/products/1/links/11/mark-not-current") &&
        init?.method === "POST"
      ) {
        links = links.map((item) => (item.id === 11 ? { ...item, isCurrent: false } : item));
        return Promise.resolve(jsonResponse(links[0]));
      }
      return Promise.resolve(jsonResponse({ code: "NOT_FOUND" }, 404));
    });
    vi.stubGlobal("fetch", fetchMock);

    const view = renderPanel("admin");
    await view.mount();

    expect(view.container.textContent).toContain("Product links");
    expect(view.container.textContent).toContain("1 current, 1 not current");
    expect(view.container.textContent).toContain("1688");
    expect(view.container.textContent).toContain("Taobao");
    expect(view.container.textContent).toContain("Current");
    expect(view.container.textContent).toContain("Not current");
    expect(view.container.textContent).toContain("Default variant ($25.00)");

    const anchors = [...view.container.querySelectorAll("a")];
    expect(anchors.map((a) => a.getAttribute("href"))).toEqual([
      "https://detail.1688.com/offer/678901234567.html",
      "https://item.taobao.com/item.htm?id=741234567890",
    ]);

    const markButton = [...view.container.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Mark not current"),
    );
    expect(markButton).toBeDefined();

    await act(async () => {
      markButton?.click();
    });
    await flushUi();

    expect(view.container.textContent).toContain("0 current, 2 not current");
    expect(
      [...view.container.querySelectorAll("button")].some((button) =>
        button.textContent?.includes("Mark not current"),
      ),
    ).toBe(false);

    await view.unmount();
  });

  test("refuses a URL longer than 1,000 characters in the Add link sheet", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, _init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith("/api/v1/staff/products/1")) {
        return Promise.resolve(jsonResponse(sampleProduct));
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

    const saveButton = [...document.querySelectorAll("button")].find((button) =>
      button.textContent?.includes("Save link"),
    );
    await act(async () => {
      saveButton?.click();
    });
    await flushUi();

    expect(document.body.textContent).toContain("Enter a URL of up to 1,000 characters.");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);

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
});
