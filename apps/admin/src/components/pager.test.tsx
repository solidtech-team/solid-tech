import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { Pager } from "@/components/pager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function renderPager(props: Parameters<typeof Pager>[0]) {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  act(() => {
    root.render(<Pager {...props} />);
  });
  return {
    container,
    unmount: () => act(() => root.unmount()),
  };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("Pager", () => {
  test("uses default -s plural and singular for 1 item", () => {
    const one = renderPager({
      page: 0,
      shown: { items: [1], page: 0, size: 20, totalItems: 1, totalPages: 1 },
      noun: "product",
      onPageChange: vi.fn(),
    });
    expect(one.container.textContent).toBe("1 product");
    one.unmount();

    const many = renderPager({
      page: 0,
      shown: { items: [1, 2, 3], page: 0, size: 20, totalItems: 3, totalPages: 1 },
      noun: "product",
      onPageChange: vi.fn(),
    });
    expect(many.container.textContent).toBe("3 products");
    many.unmount();
  });

  test("uses optional irregular plural when provided", () => {
    const one = renderPager({
      page: 0,
      shown: { items: [1], page: 0, size: 20, totalItems: 1, totalPages: 1 },
      noun: "batch",
      plural: "batches",
      onPageChange: vi.fn(),
    });
    expect(one.container.textContent).toBe("1 batch");
    one.unmount();

    const many = renderPager({
      page: 0,
      shown: { items: [1, 2, 3, 4], page: 0, size: 20, totalItems: 4, totalPages: 1 },
      noun: "batch",
      plural: "batches",
      onPageChange: vi.fn(),
    });
    expect(many.container.textContent).toBe("4 batches");
    many.unmount();
  });
});
