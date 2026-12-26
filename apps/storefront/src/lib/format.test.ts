import { describe, expect, it } from "vite-plus/test";
import { formatProductStockLine, formatUsd, formatWarranty, stockBadgeState } from "./format";

describe("formatUsd", () => {
  it("omits decimals for whole dollar amounts", () => {
    expect(formatUsd("45.00")).toBe("$45");
    expect(formatUsd("45")).toBe("$45");
    expect(formatUsd("0.00")).toBe("$0");
    expect(formatUsd("1250.00")).toBe("$1,250");
  });

  it("keeps two decimals for non-whole amounts", () => {
    expect(formatUsd("5.50")).toBe("$5.50");
    expect(formatUsd("5.5")).toBe("$5.50");
    expect(formatUsd("29.95")).toBe("$29.95");
  });
});

describe("formatWarranty", () => {
  it("formats zero days as no warranty", () => {
    expect(formatWarranty(0)).toBe("No warranty");
  });

  it("formats exact weeks, months, years and arbitrary days cleanly", () => {
    expect(formatWarranty(7)).toBe("Warranty 1 week from the day you buy");
    expect(formatWarranty(14)).toBe("Warranty 2 weeks from the day you buy");
    expect(formatWarranty(30)).toBe("Warranty 1 month from the day you buy");
    expect(formatWarranty(180)).toBe("Warranty 6 months from the day you buy");
    expect(formatWarranty(365)).toBe("Warranty 1 year from the day you buy");
    expect(formatWarranty(45)).toBe("Warranty 45 days from the day you buy");
    expect(formatWarranty(1)).toBe("Warranty 1 day from the day you buy");
  });
});

describe("stockBadgeState", () => {
  it("matches DESIGN.md thresholds", () => {
    expect(stockBadgeState(0)).toEqual({ tone: "danger", label: "Out of stock" });
    expect(stockBadgeState(1)).toEqual({ tone: "warning", label: "1 left" });
    expect(stockBadgeState(5)).toEqual({ tone: "warning", label: "5 left" });
    expect(stockBadgeState(6)).toEqual({ tone: "success", label: "In stock" });
    expect(stockBadgeState(42)).toEqual({ tone: "success", label: "In stock" });
  });
});

describe("formatProductStockLine", () => {
  it("names the chosen variant for low and out-of-stock states and keeps shortLabel plain", () => {
    expect(formatProductStockLine(8, "Ice Blue, Reaper")).toEqual({
      tone: "success",
      label: "In stock",
      shortLabel: "In stock",
    });
    expect(formatProductStockLine(3, "Ice Blue, Reaper")).toEqual({
      tone: "warning",
      label: "3 left in Ice Blue, Reaper",
      shortLabel: "3 left",
    });
    expect(formatProductStockLine(0, "Gray Orange, Reaper")).toEqual({
      tone: "danger",
      label: "Out of stock in Gray Orange, Reaper",
      shortLabel: "Out of stock",
    });
  });

  it("omits the variant suffix when there is no picker label", () => {
    expect(formatProductStockLine(2, null)).toEqual({
      tone: "warning",
      label: "2 left",
      shortLabel: "2 left",
    });
    expect(formatProductStockLine(0, null)).toEqual({
      tone: "danger",
      label: "Out of stock",
      shortLabel: "Out of stock",
    });
  });
});
