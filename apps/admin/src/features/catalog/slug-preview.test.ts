import { describe, expect, test } from "vite-plus/test";
import { slugPreview } from "@/features/catalog/slug-preview";

describe("slugPreview", () => {
  test("uses category defaults (108 chars, 'category' fallback)", () => {
    expect(slugPreview("Gaming Mice")).toBe("gaming-mice");
    expect(slugPreview("ម៉ៅស៍ !!!")).toBe("category");
    expect(slugPreview("a".repeat(140))).toHaveLength(108);
  });

  test("supports product limit (158 chars) and 'product' fallback", () => {
    expect(slugPreview("Smallwolf Mouse", 158, "product")).toBe("smallwolf-mouse");
    expect(slugPreview("ម៉ៅស៍ ថ្មី !!!", 158, "product")).toBe("product");
    expect(slugPreview("", 158, "product")).toBe("product");

    const longName = `${"smallwolf-".repeat(15)}extra-long-model-name`;
    const preview = slugPreview(longName, 158, "product");
    expect(preview.length).toBeLessThanOrEqual(158);
    expect(preview.endsWith("-")).toBe(false);
    expect(preview.length).toBeGreaterThan(108);
  });
});
