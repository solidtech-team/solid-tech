import { beforeEach, describe, expect, it } from "vite-plus/test";
import { selectCartCount, selectVariantQuantity, useCartStore } from "./cart-store";

describe("useCartStore", () => {
  beforeEach(() => {
    useCartStore.getState().clear();
    localStorage.clear();
  });

  it("refuses to add an out-of-stock variant", () => {
    const result = useCartStore.getState().addItem(101, 0);
    expect(result).toEqual({ added: false, reason: "out_of_stock", quantityInCart: 0 });
    expect(useCartStore.getState().items).toEqual([]);
  });

  it("adds an in-stock variant and caps quantity at available stock", () => {
    expect(useCartStore.getState().addItem(101, 2)).toEqual({ added: true, quantityInCart: 1 });
    expect(useCartStore.getState().addItem(101, 2)).toEqual({ added: true, quantityInCart: 2 });
    expect(useCartStore.getState().addItem(101, 2)).toEqual({
      added: false,
      reason: "stock_limit",
      quantityInCart: 2,
    });
    expect(selectCartCount(useCartStore.getState())).toBe(2);
    expect(selectVariantQuantity(useCartStore.getState().items, 101)).toBe(2);
  });

  it("persists only variantId and quantity to localStorage", () => {
    useCartStore.getState().addItem(42, 5);
    const raw = localStorage.getItem("solid-tech-cart");
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw ?? "{}") as { state?: { items?: unknown[] } };
    expect(parsed.state?.items).toEqual([{ variantId: 42, quantity: 1 }]);
  });
});
