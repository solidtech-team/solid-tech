import { describe, expect, test } from "vite-plus/test";
import {
  buildVariantPhotoPayload,
  formatMissingPhotoNote,
  inferFollowOption,
  inferPhotoTargets,
  orderSavedPhotos,
  readyLinkOptions,
  togglePhotoValue,
  valuesWithoutOwnPhoto,
  type PhotoLinkOption,
  type VariantPhotoSnapshot,
} from "@/features/catalog/variant-photo-links";

const colorLengthOptions: PhotoLinkOption[] = [
  { name: "Color", values: ["Black", "White"] },
  { name: "Length", values: ["1m", "2m"] },
];

const colorLengthVariants: VariantPhotoSnapshot[] = [
  {
    id: 1,
    isActive: true,
    optionValues: [
      { optionName: "Color", value: "Black" },
      { optionName: "Length", value: "1m" },
    ],
    photoIds: [10, 30],
  },
  {
    id: 2,
    isActive: true,
    optionValues: [
      { optionName: "Color", value: "Black" },
      { optionName: "Length", value: "2m" },
    ],
    photoIds: [10, 30],
  },
  {
    id: 3,
    isActive: true,
    optionValues: [
      { optionName: "Color", value: "White" },
      { optionName: "Length", value: "1m" },
    ],
    photoIds: [20, 30],
  },
  {
    id: 4,
    isActive: true,
    optionValues: [
      { optionName: "Color", value: "White" },
      { optionName: "Length", value: "2m" },
    ],
    photoIds: [20, 30],
  },
];

describe("variant-photo-links", () => {
  test("readyLinkOptions drops blank names and blank or duplicate values", () => {
    expect(
      readyLinkOptions([
        { name: "  ", values: ["Black"] },
        { name: "Color", values: [" Black ", "black", "", "White"] },
        { name: "Empty", values: [] },
      ]),
    ).toEqual([{ name: "Color", values: ["Black", "White"] }]);
  });

  test("inferFollowOption picks the option whose values own dedicated photos", () => {
    const lengthFirst: PhotoLinkOption[] = [
      { name: "Length", values: ["1m", "2m"] },
      { name: "Color", values: ["Black", "White"] },
    ];
    expect(inferFollowOption(lengthFirst, colorLengthVariants)).toBe("Color");
  });

  test("inferFollowOption prefers Color when no links exist yet, else the first option", () => {
    const unlinked = colorLengthVariants.map((variant) => ({ ...variant, photoIds: [] }));
    expect(
      inferFollowOption(
        [
          { name: "Length", values: ["1m", "2m"] },
          { name: "Colour", values: ["Black", "White"] },
        ],
        unlinked,
      ),
    ).toBe("Colour");
    expect(
      inferFollowOption(
        [
          { name: "Switch", values: ["Red", "Blue"] },
          { name: "Layout", values: ["ANSI", "ISO"] },
        ],
        [],
      ),
    ).toBe("Switch");
  });

  test("inferPhotoTargets distinguishes All, specific values, and unlinked legacy photos", () => {
    expect(
      inferPhotoTargets([10, 20, 30, 40], colorLengthOptions, colorLengthVariants, "Color"),
    ).toEqual({
      10: ["Black"],
      20: ["White"],
      30: "all",
      40: [],
    });
  });

  test("inferPhotoTargets keeps a single-color product's photo on its original color when a new color is added", () => {
    const blackOnlyVariant: VariantPhotoSnapshot[] = [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
    ];
    expect(
      inferPhotoTargets(
        [50],
        [{ name: "Color", values: ["Black", "Gray Orange"] }],
        blackOnlyVariant,
        "Color",
      ),
    ).toEqual({ 50: ["Black"] });
  });

  test("togglePhotoValue switches from All to one value, collapses full selection to All, and can unselect", () => {
    const values = ["Black", "White", "Gray"];
    expect(togglePhotoValue("all", "White", values)).toEqual(["White"]);
    expect(togglePhotoValue(["White"], "Black", values)).toEqual(["Black", "White"]);
    expect(togglePhotoValue(["Black", "White"], "Gray", values)).toBe("all");
    expect(togglePhotoValue(["White"], "White", values)).toEqual([]);
  });

  test("buildVariantPhotoPayload expands All and chosen values in photo display order", () => {
    const uploaded = new Map([["new-1", 99]]);
    const payload = buildVariantPhotoPayload(
      [{ key: "saved-20", savedId: 20 }, { key: "new-1" }, { key: "saved-10", savedId: 10 }],
      {
        "saved-20": ["White"],
        "new-1": "all",
        "saved-10": ["Black"],
      },
      "Color",
      colorLengthVariants,
      uploaded,
    );

    expect(payload).toEqual([
      { variantId: 1, photoIds: [99, 10] },
      { variantId: 2, photoIds: [99, 10] },
      { variantId: 3, photoIds: [20, 99] },
      { variantId: 4, photoIds: [20, 99] },
    ]);
  });

  test("orderSavedPhotos follows saved variant_images order and falls back to oldest first", () => {
    const photos = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    const variants: VariantPhotoSnapshot[] = [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [3, 1],
      },
      {
        id: 2,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [2],
      },
    ];
    expect(orderSavedPhotos(photos, variants).map((p) => p.id)).toEqual([2, 3, 1, 4]);
    expect(
      orderSavedPhotos(
        photos,
        variants.map((v) => ({ ...v, photoIds: [] })),
      ).map((p) => p.id),
    ).toEqual([1, 2, 3, 4]);
  });

  test("valuesWithoutOwnPhoto and formatMissingPhotoNote name colors without a dedicated photo", () => {
    const missingOne = valuesWithoutOwnPhoto(["Black", "White", "Gray Orange"], ["a", "b", "c"], {
      a: ["Black"],
      b: ["White"],
      c: "all",
    });
    expect(missingOne).toEqual(["Gray Orange"]);
    expect(formatMissingPhotoNote(missingOne)).toBe("Gray Orange has no photo yet.");

    expect(formatMissingPhotoNote(["Gray Orange", "Ice Blue"])).toBe(
      "Gray Orange and Ice Blue have no photo yet.",
    );
    expect(formatMissingPhotoNote(["Gray Orange", "Ice Blue", "Red"])).toBe(
      "Gray Orange, Ice Blue and Red have no photo yet.",
    );
    expect(valuesWithoutOwnPhoto(["Black"], ["a"], { a: "all" })).toEqual([]);
    expect(valuesWithoutOwnPhoto(["Black", "White"], [], {})).toEqual([]);
  });
});
