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

  test("inferPhotoTargets keeps All when a third color is added to a product with two saved colors", () => {
    const twoColorVariants: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [50],
      },
    ];
    expect(
      inferPhotoTargets(
        [50],
        [{ name: "Color", values: ["Black", "White", "Red"] }],
        twoColorVariants,
        "Color",
      ),
    ).toEqual({ 50: "all" });
  });

  test("togglePhotoValue switches from All to one value, collapses full selection to All, and can unselect", () => {
    const values = ["Black", "White", "Gray"];
    expect(togglePhotoValue("all", "White", values)).toEqual(["White"]);
    expect(togglePhotoValue(["White"], "Black", values)).toEqual(["Black", "White"]);
    expect(togglePhotoValue(["Black", "White"], "Gray", values)).toBe("all");
    expect(togglePhotoValue(["White"], "White", values)).toEqual([]);
  });

  test("buildVariantPhotoPayload expands All and chosen values in photo display order", () => {
    const payload = buildVariantPhotoPayload(
      [
        { key: "saved-20", savedId: 20 },
        { key: "new-1", savedId: 99 },
        { key: "saved-10", savedId: 10 },
      ],
      {
        "saved-20": ["White"],
        "new-1": "all",
        "saved-10": ["Black"],
      },
      "Color",
      colorLengthVariants,
      colorLengthOptions,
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

  test("inferPhotoTargets restores an archived color's photos when that color is added back", () => {
    const variantsWithArchivedWhite: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: false,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [51],
      },
    ];
    expect(
      inferPhotoTargets(
        [50, 51],
        [{ name: "Color", values: ["Black", "White"] }],
        variantsWithArchivedWhite,
        "Color",
      ),
    ).toEqual({ 50: ["Black"], 51: ["White"] });

    // When an archived color (Red) with its own photo comes back alongside two active colors that
    // share an All photo, the All photo stays "all" and Red's own photo stays on Red.
    const archivedRedReturns: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [50],
      },
      {
        id: 12,
        isActive: false,
        optionValues: [{ optionName: "Color", value: "Red" }],
        photoIds: [51],
      },
    ];
    expect(
      inferPhotoTargets(
        [50, 51],
        [{ name: "Color", values: ["Black", "White", "Red"] }],
        archivedRedReturns,
        "Color",
      ),
    ).toEqual({ 50: "all", 51: ["Red"] });

    // Active Black and archived White both have photo 50: adding White back and adding Red keeps
    // photo 50 on "all".
    const singleActivePlusArchivedAll: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: false,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [50],
      },
    ];
    expect(
      inferPhotoTargets(
        [50],
        [{ name: "Color", values: ["Black", "White", "Red"] }],
        singleActivePlusArchivedAll,
        "Color",
      ),
    ).toEqual({ 50: "all" });
  });

  test("buildVariantPhotoPayload omits variants outside the form's options or values", () => {
    const formOptions: PhotoLinkOption[] = [{ name: "Color", values: ["Black"] }];
    const savedVariants = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
      {
        id: 12,
        optionValues: [
          { optionName: "Color", value: "Black" },
          { optionName: "Length", value: "1m" },
        ],
      },
    ];

    expect(
      buildVariantPhotoPayload(
        [{ key: "saved-50", savedId: 50 }],
        { "saved-50": "all" },
        "Color",
        savedVariants,
        formOptions,
      ),
    ).toEqual([{ variantId: 10, photoIds: [50] }]);
  });

  test("inferPhotoTargets keeps saved color links when another option is added or removed", () => {
    const colorOnlyVariants: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [51],
      },
    ];
    // Adding Length to a Color-only product still reads Black->50 and White->51.
    expect(
      inferPhotoTargets(
        [50, 51],
        [
          { name: "Color", values: ["Black", "White"] },
          { name: "Length", values: ["1m", "2m"] },
        ],
        colorOnlyVariants,
        "Color",
      ),
    ).toEqual({ 50: ["Black"], 51: ["White"] });

    // Removing Length from a Color + Length product still reads Black->50 and White->51.
    expect(
      inferPhotoTargets(
        [50, 51],
        [{ name: "Color", values: ["Black", "White"] }],
        [
          {
            id: 10,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "1m" },
            ],
            photoIds: [50],
          },
          {
            id: 11,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "2m" },
            ],
            photoIds: [50],
          },
          {
            id: 12,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "White" },
              { optionName: "Length", value: "1m" },
            ],
            photoIds: [51],
          },
          {
            id: 13,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "White" },
              { optionName: "Length", value: "2m" },
            ],
            photoIds: [51],
          },
        ],
        "Color",
      ),
    ).toEqual({ 50: ["Black"], 51: ["White"] });
  });

  test("orderSavedPhotos restores an archived color's order when added back and lets active order win on conflict", () => {
    const photos = [{ id: 7 }, { id: 8 }, { id: 9 }, { id: 50 }];
    const variants: VariantPhotoSnapshot[] = [
      {
        id: 10,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [50],
      },
      {
        id: 11,
        isActive: false,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [8, 7, 9],
      },
    ];
    const ordered = orderSavedPhotos(
      photos,
      variants,
      [{ name: "Color", values: ["Black", "White"] }],
      "Color",
    ).map((p) => p.id);
    // White's restored photos keep their saved relative order 8 -> 7 -> 9.
    expect(ordered.filter((id) => id !== 50)).toEqual([8, 7, 9]);

    // When active Black has [7, 8] and archived White has [8, 7, 9], active order 7 -> 8 wins.
    const conflictOrdered = orderSavedPhotos(
      [{ id: 7 }, { id: 8 }, { id: 9 }],
      [
        {
          id: 10,
          isActive: true,
          optionValues: [{ optionName: "Color", value: "Black" }],
          photoIds: [7, 8],
        },
        {
          id: 11,
          isActive: false,
          optionValues: [{ optionName: "Color", value: "White" }],
          photoIds: [8, 7, 9],
        },
      ],
      [{ name: "Color", values: ["Black", "White"] }],
      "Color",
    ).map((p) => p.id);
    expect(conflictOrdered.indexOf(7)).toBeLessThan(conflictOrdered.indexOf(8));

    // Active [5, 1, 2] and [2, 3] vs archived [2, 1]: active order 5 -> 1 -> 2 -> 3 wins without a
    // cycle from the archived edge 2 -> 1.
    const cycleGuardedOrder = orderSavedPhotos(
      [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 5 }],
      [
        {
          id: 10,
          isActive: true,
          optionValues: [{ optionName: "Color", value: "Black" }],
          photoIds: [5, 1, 2],
        },
        {
          id: 11,
          isActive: true,
          optionValues: [{ optionName: "Color", value: "White" }],
          photoIds: [2, 3],
        },
        {
          id: 12,
          isActive: false,
          optionValues: [{ optionName: "Color", value: "Red" }],
          photoIds: [2, 1],
        },
      ],
      [{ name: "Color", values: ["Black", "White", "Red"] }],
      "Color",
    ).map((p) => p.id);
    expect(cycleGuardedOrder).toEqual([5, 1, 2, 3]);
  });

  test("inferFollowOption only picks an option that explains the saved links", () => {
    // Case 1: Color (Black, White) x Length (1m, 2m, 3m), photo 50 on 1m and 2m -> Length.
    expect(
      inferFollowOption(
        [
          { name: "Color", values: ["Black", "White"] },
          { name: "Length", values: ["1m", "2m", "3m"] },
        ],
        [
          {
            id: 1,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "1m" },
            ],
            photoIds: [50],
          },
          {
            id: 2,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "White" },
              { optionName: "Length", value: "1m" },
            ],
            photoIds: [50],
          },
          {
            id: 3,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "2m" },
            ],
            photoIds: [50],
          },
          {
            id: 4,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "White" },
              { optionName: "Length", value: "2m" },
            ],
            photoIds: [50],
          },
          {
            id: 5,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "3m" },
            ],
            photoIds: [],
          },
          {
            id: 6,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "White" },
              { optionName: "Length", value: "3m" },
            ],
            photoIds: [],
          },
        ],
      ),
    ).toBe("Length");

    // Case 2: Color (Black) x Length (1m, 2m), photo 50 on 1m and photo 51 on All -> Length.
    expect(
      inferFollowOption(
        [
          { name: "Color", values: ["Black"] },
          { name: "Length", values: ["1m", "2m"] },
        ],
        [
          {
            id: 1,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "1m" },
            ],
            photoIds: [50, 51],
          },
          {
            id: 2,
            isActive: true,
            optionValues: [
              { optionName: "Color", value: "Black" },
              { optionName: "Length", value: "2m" },
            ],
            photoIds: [51],
          },
        ],
      ),
    ).toBe("Length");

    // Case 3: Length (1m) first, Color (Black, White) second, photo 50 only on Black -> Color.
    expect(
      inferFollowOption(
        [
          { name: "Length", values: ["1m"] },
          { name: "Color", values: ["Black", "White"] },
        ],
        [
          {
            id: 1,
            isActive: true,
            optionValues: [
              { optionName: "Length", value: "1m" },
              { optionName: "Color", value: "Black" },
            ],
            photoIds: [50],
          },
          {
            id: 2,
            isActive: true,
            optionValues: [
              { optionName: "Length", value: "1m" },
              { optionName: "Color", value: "White" },
            ],
            photoIds: [],
          },
        ],
      ),
    ).toBe("Color");
  });
});
