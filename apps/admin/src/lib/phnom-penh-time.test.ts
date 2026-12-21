import { describe, expect, test } from "vite-plus/test";
import { formatShopDateTime } from "@/lib/phnom-penh-time";

describe("formatShopDateTime", () => {
  // 00:30 on 22 December in Phnom Penh, still the 21st in UTC.
  const now = new Date("2026-12-21T17:30:00Z");

  test.each([
    ["2026-12-21T17:05:00Z", "Today 00:05"],
    ["2026-12-21T16:55:00Z", "21 Dec 23:55"],
    ["2025-12-22T06:00:00Z", "22 Dec 2025 13:00"],
    ["not a date", ""],
  ])("%s is %j", (iso, expected) => {
    expect(formatShopDateTime(iso, now)).toBe(expected);
  });
});
