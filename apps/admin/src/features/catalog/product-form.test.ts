import type { Category } from "@solid-tech/api-client";
import { describe, expect, test } from "vite-plus/test";
import { buildActiveCategoryOptions } from "@/features/catalog/product-form";
import { getAdminOnlySection } from "@/lib/staff-session";

describe("buildActiveCategoryOptions", () => {
  test("lists only active categories with sub-categories nested under their parent", () => {
    const categories: Category[] = [
      { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 2 },
      {
        id: 2,
        parentId: 1,
        name: "Gaming mice",
        slug: "gaming-mice",
        isActive: true,
        activeProductCount: 1,
      },
      {
        id: 3,
        parentId: 1,
        name: "Archived sub",
        slug: "archived-sub",
        isActive: false,
        activeProductCount: 0,
      },
      {
        id: 4,
        parentId: null,
        name: "Legacy",
        slug: "legacy",
        isActive: false,
        activeProductCount: 0,
      },
    ];

    expect(buildActiveCategoryOptions(categories)).toEqual([
      { id: 1, label: "Mice" },
      { id: 2, label: "Mice › Gaming mice" },
    ]);
  });
});

describe("product route admin guards", () => {
  test("blocks employees from adding or editing products while keeping list open", () => {
    expect(getAdminOnlySection("/products")).toBeNull();
    expect(getAdminOnlySection("/products/new")?.title).toBe("Adding products");
    expect(getAdminOnlySection("/products/42/edit")?.title).toBe("Editing products");
  });
});
