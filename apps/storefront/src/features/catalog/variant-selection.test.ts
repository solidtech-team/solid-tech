import type { PublicProductVariant } from "@solid-tech/api-client";
import { describe, expect, it } from "vite-plus/test";
import {
  formatVariantLabel,
  isOptionValueOutOfStock,
  pickInitialVariant,
  resolveVariantForPick,
  selectionFromVariant,
} from "./variant-selection";

const variants: PublicProductVariant[] = [
  {
    id: 1,
    price: "5.00",
    availableStock: 0,
    optionValues: [
      { optionId: 10, optionName: "Color", optionValueId: 100, value: "Black" },
      { optionId: 20, optionName: "Length", optionValueId: 200, value: "1m" },
    ],
  },
  {
    id: 2,
    price: "7.50",
    availableStock: 4,
    optionValues: [
      { optionId: 10, optionName: "Color", optionValueId: 100, value: "Black" },
      { optionId: 20, optionName: "Length", optionValueId: 201, value: "2m" },
    ],
  },
  {
    id: 3,
    price: "5.00",
    availableStock: 10,
    optionValues: [
      { optionId: 10, optionName: "Color", optionValueId: 101, value: "White" },
      { optionId: 20, optionName: "Length", optionValueId: 200, value: "1m" },
    ],
  },
];

describe("variant-selection", () => {
  it("pre-selects the first in-stock variant", () => {
    expect(pickInitialVariant(variants)?.id).toBe(2);
  });

  it("falls back to the first variant when every variant is out of stock", () => {
    const soldOut = variants.map((v) => ({ ...v, availableStock: 0 }));
    expect(pickInitialVariant(soldOut)?.id).toBe(1);
  });

  it("resolves exact option combinations", () => {
    const initial = selectionFromVariant(variants[1]); // Black + 2m
    const picked = resolveVariantForPick(variants, initial, 20, 200); // switch Length -> 1m
    expect(picked?.id).toBe(1); // Black + 1m (out of stock, still inspectable)
  });

  it("snaps to an active variant when a combination does not exist", () => {
    const initial = selectionFromVariant(variants[1]); // Black + 2m
    // White + 2m does not exist (archived); should fall back to White + 1m (id 3)
    const picked = resolveVariantForPick(variants, initial, 10, 101);
    expect(picked?.id).toBe(3);
  });

  it("identifies option values that resolve to out-of-stock variants", () => {
    const initial = selectionFromVariant(variants[1]); // Black + 2m
    expect(isOptionValueOutOfStock(variants, initial, 20, 200)).toBe(true); // Black + 1m has 0
    expect(isOptionValueOutOfStock(variants, initial, 20, 201)).toBe(false); // Black + 2m has 4
    expect(isOptionValueOutOfStock(variants, initial, 10, 101)).toBe(false); // White snaps to 1m (10)
  });

  it("formats variant labels and returns null for default variants", () => {
    expect(formatVariantLabel(variants[1])).toBe("Black, 2m");
    expect(
      formatVariantLabel({ id: 9, price: "25.00", availableStock: 3, optionValues: [] }),
    ).toBeNull();
  });
});
