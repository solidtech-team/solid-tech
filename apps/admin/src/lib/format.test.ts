import { describe, expect, test } from "vite-plus/test";
import { formatCount, formatUsd } from "@/lib/format";

describe("formatCount", () => {
  test.each([
    [0, "0"],
    [999, "999"],
    [1234, "1,234"],
    [1234567, "1,234,567"],
  ])("%i is %s", (count, shown) => expect(formatCount(count)).toBe(shown));
});

describe("formatUsd", () => {
  test.each([
    ["0.00", "$0.00"],
    ["29.00", "$29.00"],
    ["1234.50", "$1,234.50"],
    ["12345678.99", "$12,345,678.99"],
  ])("%s is %s", (amount, shown) => expect(formatUsd(amount)).toBe(shown));
});
