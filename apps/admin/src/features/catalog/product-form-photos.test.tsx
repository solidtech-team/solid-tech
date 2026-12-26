import type { Category, ProductDetail } from "@solid-tech/api-client";
import { getGetStaffProductQueryKey } from "@solid-tech/api-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, createRouter, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import { routeTree } from "@/routeTree.gen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The test DOM can't open images. Cropping waits for `finishCropping` when a test sets it.
let finishCropping: Promise<void> | undefined;
vi.mock("@/features/catalog/photo-image", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPhoto: () => Promise.resolve({ width: 1600, height: 1200, close: () => {} }),
  makePhotoFiles: async () => {
    await finishCropping;
    return { large: new Blob(["large"]), small: new Blob(["small"]) };
  },
}));

const categories: Category[] = [
  { id: 1, parentId: null, name: "Mice", slug: "mice", isActive: true, activeProductCount: 1 },
];

const savedProduct: ProductDetail = {
  id: 7,
  categoryId: 1,
  categoryName: "Mice",
  name: "Smallwolf Mouse",
  slug: "smallwolf-mouse",
  description: null,
  warrantyDays: 7,
  flatDeliveryFee: null,
  isActive: true,
  options: [
    {
      id: 1,
      name: "Color",
      position: 0,
      values: [{ id: 101, value: "Black", position: 0 }],
    },
  ],
  variants: [
    {
      id: 10,
      price: "25.00",
      stockOnHand: 0,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
      photoIds: [],
    },
  ],
  archivedVariants: [],
  photos: [{ id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" }],
  thumbnailPhotoId: 50,
};

const otherProduct: ProductDetail = {
  ...savedProduct,
  id: 8,
  name: "Keyboard",
  slug: "keyboard",
  photos: [],
  thumbnailPhotoId: null,
};

let product: ProductDetail;
/** Every change sent to the API, in order. */
let changes: string[];
/** The last JSON body sent to PUT /variant-photos, when called. */
let variantPhotosBody: unknown;
let createAnswer: () => Response;
/** Answers PATCH /products/7 when set, for a save that is slow or fails. */
let updateAnswer: (() => Promise<Response>) | undefined;
let offline: boolean;
let queryClient: QueryClient;
let unmount = () => {};

beforeEach(() => {
  finishCropping = undefined;
  product = savedProduct;
  changes = [];
  variantPhotosBody = undefined;
  createAnswer = () => Response.json(savedProduct, { status: 201 });
  updateAnswer = undefined;
  offline = false;
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL() {} }),
  );
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    const path = url.replace(/^.*\/api\/v1\/staff/, "");
    const method = init?.method ?? "GET";
    if (method !== "GET") changes.push(`${method} ${path}`);
    if (method === "PUT" && path.endsWith("/variant-photos") && typeof init?.body === "string") {
      variantPhotosBody = JSON.parse(init.body);
    }
    if (offline && method !== "GET") return Promise.reject(new TypeError("Failed to fetch"));
    if (method === "PATCH" && updateAnswer) return updateAnswer();
    return Promise.resolve(answer(method, path));
  });
});

function answer(method: string, path: string): Response {
  if (path === "/session") {
    return Response.json({ id: 1, fullName: "Chanthy Admin", username: "chanthy", role: "admin" });
  }
  if (path === "/categories") return Response.json(categories);
  if (path === "/products" && method === "POST") return createAnswer();
  if (path.endsWith("/photos")) {
    return Response.json({ id: 51, url: "/a", smallUrl: "/b" }, { status: 201 });
  }
  if (path === "/products/7") return Response.json(product);
  if (path === "/products/8") return Response.json(otherProduct);
  if (method === "DELETE" || method === "PUT") return new Response(null, { status: 204 });
  return Response.json({ items: [], page: 0, size: 20, totalItems: 0, totalPages: 0 });
}

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function openPage(path: string) {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  unmount = () => act(() => root.unmount());
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    ),
  );
  await settled(() =>
    expect(document.querySelector("#product-category option + option")).toBeTruthy(),
  );
  return router;
}

const settled = (check: () => void) => act(() => vi.waitFor(check, { timeout: 3000 }));
const button = (label: string) =>
  [...document.querySelectorAll<HTMLButtonElement>("button")].find(
    (element) => element.textContent?.trim() === label,
  );
const saveButton = () => document.querySelector<HTMLButtonElement>("button[type=submit]")!;
// Save stays focusable while it can't be used, so it says so with aria-disabled.
const canSave = () => saveButton().getAttribute("aria-disabled") !== "true";
const save = () => act(async () => saveButton().click());

async function fill(id: string, value: string) {
  const input = document.querySelector<HTMLInputElement | HTMLSelectElement>(`#${id}`)!;
  await act(async () => {
    const prototype = Object.getPrototypeOf(input) as object;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function pickPhoto() {
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  const files = [new File(["x"], "mouse.jpg", { type: "image/jpeg" })];
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function fillNewProduct() {
  await fill("product-name", "Smallwolf Mouse");
  await fill("product-category", "1");
  await act(async () => button("Add option")!.click());
  await fill("product-option-name-0", "Color");
  await fill("product-option-value-0", "Black");
  await act(async () => button("Add value")!.click());
  await fill("product-variant-price-0", "25.00");
}

describe("photos in the product form", () => {
  test("a new product is created first, then its photos upload from the Products page", async () => {
    const router = await openPage("/products/new");
    await fillNewProduct();
    await pickPhoto();
    expect(changes).toEqual([]);

    await save();

    await settled(() =>
      expect(changes).toEqual([
        "POST /products",
        "POST /products/7/photos",
        "PUT /products/7/thumbnail",
        "PUT /products/7/variant-photos",
      ]),
    );
    expect(variantPhotosBody).toEqual({ variants: [{ variantId: 10, photoIds: [51] }] });
    expect(router.state.location.pathname).toBe("/products");
  });

  test("nothing uploads when the product can't be created, and its photos stay", async () => {
    createAnswer = () => Response.json({ code: "PRODUCT_SLUG_CONFLICT" }, { status: 409 });
    const router = await openPage("/products/new");
    await fillNewProduct();
    await pickPhoto();

    await save();

    await settled(() =>
      expect(document.body.textContent).toContain("That product name was just taken."),
    );
    expect(changes).toEqual(["POST /products"]);
    expect(router.state.location.pathname).toBe("/products/new");
    expect(document.querySelector('[role="radio"][aria-label^="Photo 1"]')).not.toBeNull();
  });

  test("editing a product saves it, then its photo changes", async () => {
    await openPage("/products/7/edit");
    await pickPhoto();

    await save();

    await settled(() =>
      expect(changes).toEqual([
        "PATCH /products/7",
        "POST /products/7/photos",
        "PUT /products/7/variant-photos",
      ]),
    );
    expect(variantPhotosBody).toEqual({ variants: [{ variantId: 10, photoIds: [51] }] });
  });

  test("linking a saved photo to a color enables Save and persists the link to every variant with that color", async () => {
    product = {
      ...savedProduct,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [
            { id: 201, value: "1m", position: 0 },
            { id: 202, value: "2m", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "5.00",
          stockOnHand: 2,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [],
        },
        {
          id: 11,
          price: "7.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [],
        },
        {
          id: 12,
          price: "5.00",
          stockOnHand: 3,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [],
        },
        {
          id: 13,
          price: "7.00",
          stockOnHand: 1,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [],
        },
      ],
    };

    await openPage("/products/7/edit");
    expect(canSave()).toBe(false);

    await act(async () => button("White")!.click());
    expect(canSave()).toBe(true);

    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [] },
        { variantId: 11, photoIds: [] },
        { variantId: 12, photoIds: [50] },
        { variantId: 13, photoIds: [50] },
      ],
    });
  });

  test("removing a linked photo deletes it without needing an extra variant-photos call", async () => {
    product = {
      ...savedProduct,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [50] }],
    };

    await openPage("/products/7/edit");
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label="Remove photo 1"]')!.click(),
    );
    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "DELETE /products/7/photos/50"]),
    );
  });

  test("reordering linked photos enables Save, persists the new order, and reopens in that order", async () => {
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      ],
      thumbnailPhotoId: 50,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [51, 50] }],
    };

    await openPage("/products/7/edit");
    expect(canSave()).toBe(false);
    // Saved order [51, 50] means photo 51 is first and thumbnail 50 is second (opened first).
    const initialSrcs = [...document.querySelectorAll<HTMLImageElement>("[role=radio] img")].map(
      (img) => img.getAttribute("src"),
    );
    expect(initialSrcs).toEqual(["/media/51-640.webp", "/media/50-640.webp"]);

    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label="Move photo left"]')!.click(),
    );
    expect(canSave()).toBe(true);

    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [{ variantId: 10, photoIds: [50, 51] }],
    });
  });

  test("adding a new color in the Options editor immediately shows its photo chip and missing-photo note", async () => {
    product = {
      ...savedProduct,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [50] }],
    };

    await openPage("/products/7/edit");
    await fill("product-option-value-0", "Gray Orange");
    await act(async () => button("Add value")!.click());

    expect(button("Gray Orange")).toBeDefined();
    expect(document.body.textContent).toContain("Gray Orange has no photo yet.");
  });

  test("an archived color keeps its photos on open and rename, and gets them back when re-added", async () => {
    const archivedWhiteVariant = {
      id: 11,
      price: "25.00",
      stockOnHand: 0,
      isActive: false,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
      photoIds: [51],
    };
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      ],
      thumbnailPhotoId: 50,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [50] }],
      archivedVariants: [archivedWhiteVariant],
    };

    // 1. Opening with archived White leaves Save off.
    await openPage("/products/7/edit");
    expect(canSave()).toBe(false);

    // 2. Renaming and saving doesn't wipe White's photo links.
    await fill("product-name", "Smallwolf Mouse Pro");
    await save();
    await settled(() => expect(changes).toEqual(["PATCH /products/7"]));
    expect(variantPhotosBody).toBeUndefined();

    // 3. Adding White back restores photo 51 on White and saving keeps both colors' photos.
    unmount();
    changes = [];
    variantPhotosBody = undefined;
    const restoredProduct: ProductDetail = {
      ...product,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [
        { ...savedProduct.variants[0]!, photoIds: [50] },
        { ...archivedWhiteVariant, isActive: true },
      ],
      archivedVariants: [],
    };
    updateAnswer = () => Promise.resolve(Response.json(restoredProduct));

    await openPage("/products/7/edit");
    await fill("product-option-value-0", "White");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-1", "25.00");

    const secondTile = document.querySelectorAll<HTMLElement>("[role=radio]")[1]!;
    await act(async () => secondTile.click());
    expect(button("White")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("false");

    await save();
    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [51] },
      ],
    });
  });

  test("an All photo stays All when a new color is added and links to the new color on save", async () => {
    const blackVariant = {
      id: 10,
      price: "25.00",
      stockOnHand: 2,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
      photoIds: [50],
    };
    const whiteVariant = {
      id: 11,
      price: "25.00",
      stockOnHand: 1,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
      photoIds: [50],
    };
    const redVariant = {
      id: 12,
      price: "25.00",
      stockOnHand: 0,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 103, value: "Red" }],
      photoIds: [],
    };
    product = {
      ...savedProduct,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [blackVariant, whiteVariant],
      archivedVariants: [],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            {
              id: 1,
              name: "Color",
              position: 0,
              values: [
                { id: 101, value: "Black", position: 0 },
                { id: 102, value: "White", position: 1 },
                { id: 103, value: "Red", position: 2 },
              ],
            },
          ],
          variants: [blackVariant, whiteVariant, redVariant],
        }),
      );

    await openPage("/products/7/edit");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await fill("product-option-value-0", "Red");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-2", "25.00");

    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await save();
    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [50] },
        { variantId: 12, photoIds: [50] },
      ],
    });
  });

  test("adding an option with a new photo keeps existing color photos on their colors", async () => {
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 52, url: "/media/52.webp", smallUrl: "/media/52-640.webp" },
      ],
      thumbnailPhotoId: 50,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
          photoIds: [50],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
          photoIds: [52],
        },
      ],
      archivedVariants: [],
    };
    const updatedWithLength: ProductDetail = {
      ...product,
      options: [
        ...product.options,
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [
            { id: 201, value: "1m", position: 0 },
            { id: 202, value: "2m", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [50],
        },
        {
          id: 12,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [50],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [52],
        },
        {
          id: 13,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [52],
        },
      ],
    };
    updateAnswer = () => Promise.resolve(Response.json(updatedWithLength));

    await openPage("/products/7/edit");
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Length");
    const addValueButtons = () =>
      [...document.querySelectorAll("button")].filter((el) => el.textContent === "Add value");
    await fill("product-option-value-1", "1m");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-option-value-1", "2m");
    await act(async () => addValueButtons()[1]!.click());
    for (let i = 0; i < 4; i++) {
      await fill(`product-variant-price-${i}`, "25.00");
    }

    // Photo 50 stays linked to Black even after Length is added.
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    await pickPhoto();
    await save();

    await settled(() =>
      expect(changes).toEqual([
        "PATCH /products/7",
        "POST /products/7/photos",
        "PUT /products/7/variant-photos",
      ]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50, 51] },
        { variantId: 12, photoIds: [50, 51] },
        { variantId: 11, photoIds: [52, 51] },
        { variantId: 13, photoIds: [52, 51] },
      ],
    });
  });

  test("removing an option keeps existing color photos on their colors", async () => {
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      ],
      thumbnailPhotoId: 50,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [
            { id: 201, value: "1m", position: 0 },
            { id: 202, value: "2m", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [50],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [50],
        },
        {
          id: 12,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [51],
        },
        {
          id: 13,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [51],
        },
      ],
      archivedVariants: [],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [product.options[0]!],
          variants: [
            {
              id: 20,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
              ],
              photoIds: [],
            },
            {
              id: 21,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
              ],
              photoIds: [],
            },
          ],
        }),
      );

    await openPage("/products/7/edit");
    await act(async () =>
      document.querySelector<HTMLButtonElement>('[aria-label="Remove option Length"]')!.click(),
    );
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 20, photoIds: [50] },
        { variantId: 21, photoIds: [51] },
      ],
    });
  });

  test("adding an option while unlinking the only linked photo sends empty photoIds", async () => {
    product = {
      ...savedProduct,
      variants: [{ ...savedProduct.variants[0]!, stockOnHand: 0, photoIds: [50] }],
      archivedVariants: [],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            ...product.options,
            {
              id: 2,
              name: "Length",
              position: 1,
              values: [
                { id: 201, value: "1m", position: 0 },
                { id: 202, value: "2m", position: 1 },
              ],
            },
          ],
          variants: [
            {
              id: 10,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
                { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
              ],
              photoIds: [50],
            },
            {
              id: 12,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
                { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
              ],
              photoIds: [50],
            },
          ],
        }),
      );

    await openPage("/products/7/edit");
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Length");
    const addValueButtons = () =>
      [...document.querySelectorAll("button")].filter((el) => el.textContent === "Add value");
    await fill("product-option-value-1", "1m");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-option-value-1", "2m");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    // Unlink photo 50 by clicking Black off (All -> Black -> []).
    await act(async () => button("Black")!.click());
    await act(async () => button("Black")!.click());
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("false");

    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [] },
        { variantId: 12, photoIds: [] },
      ],
    });
  });

  test("adding back an archived color restores its saved photo order", async () => {
    const archivedWhite = {
      id: 11,
      price: "25.00",
      stockOnHand: 0,
      isActive: false,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
      photoIds: [8, 7, 9],
    };
    product = {
      ...savedProduct,
      photos: [
        { id: 7, url: "/media/7.webp", smallUrl: "/media/7-640.webp" },
        { id: 8, url: "/media/8.webp", smallUrl: "/media/8-640.webp" },
        { id: 9, url: "/media/9.webp", smallUrl: "/media/9-640.webp" },
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
      ],
      thumbnailPhotoId: 50,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [50] }],
      archivedVariants: [archivedWhite],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            {
              id: 1,
              name: "Color",
              position: 0,
              values: [
                { id: 101, value: "Black", position: 0 },
                { id: 102, value: "White", position: 1 },
              ],
            },
          ],
          variants: [
            { ...savedProduct.variants[0]!, photoIds: [50] },
            { ...archivedWhite, isActive: true },
          ],
          archivedVariants: [],
        }),
      );

    await openPage("/products/7/edit");
    await fill("product-option-value-0", "White");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-1", "25.00");

    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [8, 7, 9] },
      ],
    });
  });

  test("renaming an unsaved option keeps its pressed photo chips and sends the links on save", async () => {
    createAnswer = () =>
      Response.json(
        {
          ...savedProduct,
          options: [
            {
              id: 1,
              name: "Colour",
              position: 0,
              values: [
                { id: 101, value: "Black", position: 0 },
                { id: 102, value: "White", position: 1 },
              ],
            },
          ],
          variants: [
            {
              id: 10,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Colour", optionValueId: 101, value: "Black" },
              ],
              photoIds: [],
            },
            {
              id: 11,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Colour", optionValueId: 102, value: "White" },
              ],
              photoIds: [],
            },
          ],
        },
        { status: 201 },
      );

    await openPage("/products/new");
    await fillNewProduct();
    await fill("product-option-value-0", "White");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-1", "25.00");

    await pickPhoto();
    await act(async () => button("Black")!.click());
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("false");

    // Rename unsaved option from Color to Colour: Black chip must stay pressed.
    await fill("product-option-name-0", "Colour");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");

    await save();

    await settled(() =>
      expect(changes).toEqual([
        "POST /products",
        "POST /products/7/photos",
        "PUT /products/7/thumbnail",
        "PUT /products/7/variant-photos",
      ]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [51] },
        { variantId: 11, photoIds: [] },
      ],
    });
  });

  test("reopening products with multi-value or single-value option links picks the explaining option and leaves Save off", async () => {
    // 1. Color (Black, White) x Length (1m, 2m, 3m), photo 50 on 1m and 2m.
    product = {
      ...savedProduct,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [
            { id: 201, value: "1m", position: 0 },
            { id: 202, value: "2m", position: 1 },
            { id: 203, value: "3m", position: 2 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [50],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [50],
        },
        {
          id: 12,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [50],
        },
        {
          id: 13,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [50],
        },
        {
          id: 14,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 203, value: "3m" },
          ],
          photoIds: [],
        },
        {
          id: 15,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
            { optionId: 2, optionName: "Length", optionValueId: 203, value: "3m" },
          ],
          photoIds: [],
        },
      ],
      archivedVariants: [],
    };
    await openPage("/products/7/edit");
    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Length",
    );
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("2m")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("3m")?.getAttribute("aria-pressed")).toBe("false");
    expect(canSave()).toBe(false);

    // 2. Color (Black) x Length (1m, 2m), photo 50 on 1m and photo 51 on All.
    unmount();
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      ],
      thumbnailPhotoId: 50,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [{ id: 101, value: "Black", position: 0 }],
        },
        {
          id: 2,
          name: "Length",
          position: 1,
          values: [
            { id: 201, value: "1m", position: 0 },
            { id: 202, value: "2m", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
          ],
          photoIds: [50, 51],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
            { optionId: 2, optionName: "Length", optionValueId: 202, value: "2m" },
          ],
          photoIds: [51],
        },
      ],
      archivedVariants: [],
    };
    await openPage("/products/7/edit");
    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Length",
    );
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("2m")?.getAttribute("aria-pressed")).toBe("false");
    await act(async () => document.querySelectorAll<HTMLElement>("[role=radio]")[1]!.click());
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");
    expect(canSave()).toBe(false);

    // 3. Length (1m) first, Color (Black, White) second, photo 50 only on Black.
    unmount();
    product = {
      ...savedProduct,
      options: [
        {
          id: 2,
          name: "Length",
          position: 0,
          values: [{ id: 201, value: "1m", position: 0 }],
        },
        {
          id: 1,
          name: "Color",
          position: 1,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
            { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
          ],
          photoIds: [50],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [
            { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
            { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
          ],
          photoIds: [],
        },
      ],
      archivedVariants: [],
    };
    await openPage("/products/7/edit");
    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Color",
    );
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");
    expect(canSave()).toBe(false);
  });

  test("pressing a value chip locks Photos follow when a Color option is added or renamed", async () => {
    // Case 1: New product with Length (1m, 2m), press 1m, then add Color (Black).
    createAnswer = () =>
      Response.json(
        {
          ...savedProduct,
          options: [
            {
              id: 1,
              name: "Length",
              position: 0,
              values: [
                { id: 101, value: "1m", position: 0 },
                { id: 102, value: "2m", position: 1 },
              ],
            },
            {
              id: 2,
              name: "Color",
              position: 1,
              values: [{ id: 201, value: "Black", position: 0 }],
            },
          ],
          variants: [
            {
              id: 10,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Length", optionValueId: 101, value: "1m" },
                { optionId: 2, optionName: "Color", optionValueId: 201, value: "Black" },
              ],
              photoIds: [],
            },
            {
              id: 11,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Length", optionValueId: 102, value: "2m" },
                { optionId: 2, optionName: "Color", optionValueId: 201, value: "Black" },
              ],
              photoIds: [],
            },
          ],
        },
        { status: 201 },
      );

    await openPage("/products/new");
    await fill("product-name", "USB-C Cable");
    await fill("product-category", "1");
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-0", "Length");
    await fill("product-option-value-0", "1m");
    await act(async () => button("Add value")!.click());
    await fill("product-option-value-0", "2m");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    await pickPhoto();
    await act(async () => button("1m")!.click());
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");

    // Add option Color with Black: Photos follow must stay Length and 1m must stay pressed.
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Color");
    const addValueButtons = () =>
      [...document.querySelectorAll("button")].filter((el) => el.textContent === "Add value");
    await fill("product-option-value-1", "Black");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Length",
    );
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");

    await save();
    await settled(() =>
      expect(changes).toEqual([
        "POST /products",
        "POST /products/7/photos",
        "PUT /products/7/thumbnail",
        "PUT /products/7/variant-photos",
      ]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [51] },
        { variantId: 11, photoIds: [] },
      ],
    });

    // Case 2: Unsaved Length and Color, press Black, then rename Color to Finish.
    unmount();
    await openPage("/products/new");
    await fill("product-name", "USB-C Cable 2");
    await fill("product-category", "1");
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-0", "Length");
    await fill("product-option-value-0", "1m");
    await act(async () => addValueButtons()[0]!.click());
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Color");
    await fill("product-option-value-1", "Black");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-option-value-1", "White");
    await act(async () => addValueButtons()[1]!.click());

    await pickPhoto();
    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Color",
    );
    await act(async () => button("Black")!.click());
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");

    await fill("product-option-name-1", "Finish");
    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Finish",
    );
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
  });

  test("following a newly added option keeps the saved photo order", async () => {
    product = {
      ...savedProduct,
      photos: [
        { id: 7, url: "/media/7.webp", smallUrl: "/media/7-640.webp" },
        { id: 8, url: "/media/8.webp", smallUrl: "/media/8-640.webp" },
        { id: 9, url: "/media/9.webp", smallUrl: "/media/9-640.webp" },
      ],
      thumbnailPhotoId: 9,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
          photoIds: [9, 7, 8],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
          photoIds: [9, 7, 8],
        },
      ],
      archivedVariants: [],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            ...product.options,
            {
              id: 2,
              name: "Length",
              position: 1,
              values: [{ id: 201, value: "1m", position: 0 }],
            },
          ],
          variants: [
            {
              id: 10,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" },
                { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
              ],
              photoIds: [9, 7, 8],
            },
            {
              id: 11,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Color", optionValueId: 102, value: "White" },
                { optionId: 2, optionName: "Length", optionValueId: 201, value: "1m" },
              ],
              photoIds: [9, 7, 8],
            },
          ],
        }),
      );

    await openPage("/products/7/edit");
    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Length");
    const addValueButtons = () =>
      [...document.querySelectorAll("button")].filter((el) => el.textContent === "Add value");
    await fill("product-option-value-1", "1m");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    // Switch Photos follow to the newly added Length option and save: order stays [9, 7, 8].
    await fill("product-photos-follow", "Length");
    await save();

    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [9, 7, 8] },
        { variantId: 11, photoIds: [9, 7, 8] },
      ],
    });
  });

  test("changing only a variant price sends PATCH and does not rewrite photo links", async () => {
    product = {
      ...savedProduct,
      variants: [{ ...savedProduct.variants[0]!, photoIds: [50] }],
      archivedVariants: [],
    };

    const router = await openPage("/products/7/edit");
    await fill("product-variant-price-0", "29.00");
    await save();

    await settled(() => expect(router.state.location.pathname).toBe("/products"));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(changes).toEqual(["PATCH /products/7"]);
    expect(variantPhotosBody).toBeUndefined();
  });

  test("adding back an archived color keeps an All photo on All and links both photos to that color", async () => {
    const blackVariant = {
      id: 10,
      price: "25.00",
      stockOnHand: 2,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
      photoIds: [50],
    };
    const whiteVariant = {
      id: 11,
      price: "25.00",
      stockOnHand: 1,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
      photoIds: [50],
    };
    const archivedRedVariant = {
      id: 12,
      price: "25.00",
      stockOnHand: 0,
      isActive: false,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 103, value: "Red" }],
      photoIds: [51],
    };
    product = {
      ...savedProduct,
      photos: [
        { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
        { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      ],
      thumbnailPhotoId: 50,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [
            { id: 101, value: "Black", position: 0 },
            { id: 102, value: "White", position: 1 },
          ],
        },
      ],
      variants: [blackVariant, whiteVariant],
      archivedVariants: [archivedRedVariant],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            {
              id: 1,
              name: "Color",
              position: 0,
              values: [
                { id: 101, value: "Black", position: 0 },
                { id: 102, value: "White", position: 1 },
                { id: 103, value: "Red", position: 2 },
              ],
            },
          ],
          variants: [blackVariant, whiteVariant, { ...archivedRedVariant, isActive: true }],
          archivedVariants: [],
        }),
      );

    await openPage("/products/7/edit");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await fill("product-option-value-0", "Red");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-2", "25.00");

    // Photo 50 stays All, and photo 51 is restored on Red.
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await save();
    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [50] },
        { variantId: 12, photoIds: [50, 51] },
      ],
    });
  });

  test("pressing All locks Photos follow when a Color option is added on an existing product", async () => {
    product = {
      ...savedProduct,
      options: [
        {
          id: 1,
          name: "Length",
          position: 0,
          values: [
            { id: 101, value: "1m", position: 0 },
            { id: 102, value: "2m", position: 1 },
          ],
        },
      ],
      variants: [
        {
          id: 10,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Length", optionValueId: 101, value: "1m" }],
          photoIds: [],
        },
        {
          id: 11,
          price: "25.00",
          stockOnHand: 0,
          isActive: true,
          optionValues: [{ optionId: 1, optionName: "Length", optionValueId: 102, value: "2m" }],
          photoIds: [],
        },
      ],
      archivedVariants: [],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            ...product.options,
            {
              id: 2,
              name: "Color",
              position: 1,
              values: [{ id: 201, value: "Black", position: 0 }],
            },
          ],
          variants: [
            {
              id: 10,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Length", optionValueId: 101, value: "1m" },
                { optionId: 2, optionName: "Color", optionValueId: 201, value: "Black" },
              ],
              photoIds: [],
            },
            {
              id: 11,
              price: "25.00",
              stockOnHand: 0,
              isActive: true,
              optionValues: [
                { optionId: 1, optionName: "Length", optionValueId: 102, value: "2m" },
                { optionId: 2, optionName: "Color", optionValueId: 201, value: "Black" },
              ],
              photoIds: [],
            },
          ],
        }),
      );

    await openPage("/products/7/edit");
    await act(async () => button("All")!.click());
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await act(async () => button("Add option")!.click());
    await fill("product-option-name-1", "Color");
    const addValueButtons = () =>
      [...document.querySelectorAll("button")].filter((el) => el.textContent === "Add value");
    await fill("product-option-value-1", "Black");
    await act(async () => addValueButtons()[1]!.click());
    await fill("product-variant-price-0", "25.00");
    await fill("product-variant-price-1", "25.00");

    expect(document.querySelector<HTMLSelectElement>("#product-photos-follow")?.value).toBe(
      "Length",
    );
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await save();
    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [50] },
      ],
    });
  });

  describe("All pressed on a saved photo without links", () => {
    const length = {
      id: 1,
      name: "Length",
      position: 0,
      values: [
        { id: 101, value: "1m", position: 0 },
        { id: 102, value: "2m", position: 1 },
      ],
    };
    const color = {
      id: 2,
      name: "Color",
      position: 1,
      values: [{ id: 201, value: "Black", position: 0 }],
    };
    const oneMeter = { optionId: 1, optionName: "Length", optionValueId: 101, value: "1m" };
    const twoMeters = { optionId: 1, optionName: "Length", optionValueId: 102, value: "2m" };
    const black = { optionId: 2, optionName: "Color", optionValueId: 201, value: "Black" };
    const variant = { ...savedProduct.variants[0]!, photoIds: [] };
    const withLength: ProductDetail = {
      ...savedProduct,
      options: [length],
      variants: [
        { ...variant, id: 10, optionValues: [oneMeter] },
        { ...variant, id: 11, optionValues: [twoMeters] },
      ],
    };
    const withLengthAndColor: ProductDetail = {
      ...savedProduct,
      options: [length, color],
      variants: [
        { ...variant, id: 10, optionValues: [oneMeter, black] },
        { ...variant, id: 11, optionValues: [twoMeters, black] },
      ],
    };
    const isPressed = (label: string) => button(label)?.getAttribute("aria-pressed") === "true";

    test("stays when Photos follow is switched, until a value is pressed", async () => {
      product = withLengthAndColor;
      await openPage("/products/7/edit");
      await fill("product-photos-follow", "Length");
      await act(async () => button("All")!.click());

      await fill("product-photos-follow", "Color");
      expect(isPressed("All")).toBe(true);
      expect(canSave()).toBe(true);

      await act(async () => button("Black")!.click());
      expect(isPressed("Black")).toBe(true);
      expect(isPressed("All")).toBe(false);
    });

    test("is saved for every variant when the photos follow an option added after it", async () => {
      product = withLength;
      updateAnswer = () => Promise.resolve(Response.json(withLengthAndColor));
      await openPage("/products/7/edit");
      await act(async () => button("All")!.click());

      await act(async () => button("Add option")!.click());
      await fill("product-option-name-1", "Color");
      await fill("product-option-value-1", "Black");
      const addValueButtons = [...document.querySelectorAll("button")].filter(
        (el) => el.textContent === "Add value",
      );
      await act(async () => addValueButtons[1]!.click());
      await fill("product-variant-price-0", "25.00");
      await fill("product-variant-price-1", "25.00");
      await fill("product-photos-follow", "Color");
      expect(isPressed("All")).toBe(true);

      await save();
      await settled(() =>
        expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
      );
      expect(variantPhotosBody).toEqual({
        variants: [
          { variantId: 10, photoIds: [50] },
          { variantId: 11, photoIds: [50] },
        ],
      });
    });

    test("stays when the option the photos follow is removed", async () => {
      product = withLengthAndColor;
      await openPage("/products/7/edit");
      await act(async () => button("All")!.click());

      await act(async () =>
        document.querySelector<HTMLElement>('[aria-label="Remove option Color"]')!.click(),
      );

      expect(isPressed("All")).toBe(true);
    });
  });

  test("adding back an archived color alongside a single active color and a new color keeps All", async () => {
    const blackVariant = {
      id: 10,
      price: "25.00",
      stockOnHand: 2,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 101, value: "Black" }],
      photoIds: [50],
    };
    const archivedWhiteVariant = {
      id: 11,
      price: "25.00",
      stockOnHand: 0,
      isActive: false,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 102, value: "White" }],
      photoIds: [50],
    };
    const redVariant = {
      id: 12,
      price: "25.00",
      stockOnHand: 0,
      isActive: true,
      optionValues: [{ optionId: 1, optionName: "Color", optionValueId: 103, value: "Red" }],
      photoIds: [],
    };
    product = {
      ...savedProduct,
      options: [
        {
          id: 1,
          name: "Color",
          position: 0,
          values: [{ id: 101, value: "Black", position: 0 }],
        },
      ],
      variants: [blackVariant],
      archivedVariants: [archivedWhiteVariant],
    };
    updateAnswer = () =>
      Promise.resolve(
        Response.json({
          ...product,
          options: [
            {
              id: 1,
              name: "Color",
              position: 0,
              values: [
                { id: 101, value: "Black", position: 0 },
                { id: 102, value: "White", position: 1 },
                { id: 103, value: "Red", position: 2 },
              ],
            },
          ],
          variants: [blackVariant, { ...archivedWhiteVariant, isActive: true }, redVariant],
          archivedVariants: [],
        }),
      );

    await openPage("/products/7/edit");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await fill("product-option-value-0", "White");
    await act(async () => button("Add value")!.click());
    await fill("product-option-value-0", "Red");
    await act(async () => button("Add value")!.click());
    await fill("product-variant-price-1", "25.00");
    await fill("product-variant-price-2", "25.00");

    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    await save();
    await settled(() =>
      expect(changes).toEqual(["PATCH /products/7", "PUT /products/7/variant-photos"]),
    );
    expect(variantPhotosBody).toEqual({
      variants: [
        { variantId: 10, photoIds: [50] },
        { variantId: 11, photoIds: [50] },
        { variantId: 12, photoIds: [50] },
      ],
    });
  });

  test("a photo picked for one product doesn't follow the admin to another", async () => {
    const router = await openPage("/products/7/edit");
    const open = async (id: string, name: string) => {
      await act(() => router.navigate({ to: "/products/$id/edit", params: { id } }));
      await settled(() =>
        expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe(name),
      );
    };
    await open("8", "Keyboard");
    await pickPhoto();
    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(1);

    // As "Open product" in a toast does. The picked photo isn't saved, so leaving asks first;
    // product 7 is cached, so its form shows as soon as the admin leaves.
    // The navigation waits for the answer, so it isn't awaited; the question shows a tick later.
    act(() => void router.navigate({ to: "/products/$id/edit", params: { id: "7" } }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Leave")).toBeTruthy());
    await act(async () => button("Leave")!.click());
    await settled(() =>
      expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe(
        "Smallwolf Mouse",
      ),
    );

    expect(document.querySelectorAll('[role="radio"]')).toHaveLength(1);
    expect(document.querySelector('img[alt="Photo 2, not saved yet"]')).toBeNull();
  });

  test("a link being added to one product closes when a toast opens another", async () => {
    const router = await openPage("/products/8/edit");
    await settled(() => expect(button("Add link")).toBeTruthy());
    offline = true;
    await act(() =>
      savePhotosInBackground({
        productId: 7,
        changes: { removedIds: [50], added: [] },
        variants: [],
        queryClient,
        openProduct: () => void router.navigate({ to: "/products/$id/edit", params: { id: "7" } }),
      }),
    );
    offline = false;
    await act(async () => button("Add link")!.click());
    await settled(() => expect(document.querySelector("#product-link-url")).not.toBeNull());
    await fill("product-link-url", "https://item.taobao.com/item.htm?id=8");

    await act(async () => button("Open product")!.click());

    await settled(() =>
      expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe(
        "Smallwolf Mouse",
      ),
    );
    expect(document.querySelector("#product-link-url")).toBeNull();
  });

  test("saving waits for a photo that is still being cropped", async () => {
    let finish = () => {};
    finishCropping = new Promise((resolve) => (finish = resolve));
    await openPage("/products/7/edit");
    await pickPhoto();
    expect(canSave()).toBe(false);

    await act(async () => finish());

    await settled(() => expect(canSave()).toBe(true));
  });

  test("an earlier upload that finishes shows its photo and keeps what was typed", async () => {
    await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");

    product = {
      ...savedProduct,
      photos: [...savedProduct.photos, { id: 51, url: "/a", smallUrl: "/b" }],
    };
    await act(() =>
      queryClient.invalidateQueries({ queryKey: getGetStaffProductQueryKey(savedProduct.id) }),
    );

    await settled(() =>
      expect(document.querySelector('[role="radio"][aria-label^="Photo 2"]')).not.toBeNull(),
    );
    expect(document.querySelector<HTMLInputElement>("#product-name")!.value).toBe(
      "Smallwolf Mouse Pro",
    );
  });
});

describe("the product form page", () => {
  test("Save waits for a change, and leaving with one asks first", async () => {
    const router = await openPage("/products/7/edit");
    expect(canSave()).toBe(false);

    await fill("product-name", "Smallwolf Mouse Pro");
    expect(canSave()).toBe(true);

    act(() => void router.navigate({ to: "/products" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Stay")).toBeTruthy());
    await act(async () => button("Stay")!.click());

    expect(router.state.location.pathname).toBe("/products/7/edit");
    expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe(
      "Smallwolf Mouse Pro",
    );
  });

  test("a saved change goes back to Products without asking", async () => {
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");

    await save();

    await settled(() => expect(router.state.location.pathname).toBe("/products"));
    expect(changes).toEqual(["PATCH /products/7"]);
    expect(button("Leave")).toBeUndefined();
  });

  test("leaving while a save runs still asks, and a failed save keeps the changes", async () => {
    let fail = () => {};
    updateAnswer = () =>
      new Promise((resolve) => {
        fail = () => resolve(Response.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
      });
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");
    await save();

    act(() => void router.navigate({ to: "/products" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Stay")).toBeTruthy());
    await act(async () => button("Stay")!.click());
    await act(async () => fail());

    await settled(() =>
      expect(document.querySelector('[data-slot="error-summary"]')?.textContent).toBeTruthy(),
    );
    expect(router.state.location.pathname).toBe("/products/7/edit");
    expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe(
      "Smallwolf Mouse Pro",
    );
  });

  test("signing out with changes asks first, and Stay keeps the person signed in", async () => {
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");

    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Chanthy Admin, Admin"]')!.click(),
    );
    const signOut = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === "Sign out",
    );
    await act(async () => signOut!.click());
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Stay")).toBeTruthy());
    await act(async () => button("Stay")!.click());
    await act(() => new Promise((resolve) => setTimeout(resolve)));

    expect(changes).toEqual([]);
    expect(router.state.location.pathname).toBe("/products/7/edit");

    // Stay called the sign-out off: going to Overview later doesn't sign out.
    act(() => void router.navigate({ to: "/" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Leave")).toBeTruthy());
    await act(async () => button("Leave")!.click());
    await settled(() => expect(router.state.location.pathname).toBe("/"));
    // Time for a sign-out still armed to send its DELETE.
    await act(() => new Promise((resolve) => setTimeout(resolve, 300)));
    expect(changes).toEqual([]);
  });

  test("signing out with nothing changed signs out at once", async () => {
    const router = await openPage("/products/7/edit");

    await act(async () =>
      document.querySelector<HTMLElement>('[aria-label="Chanthy Admin, Admin"]')!.click(),
    );
    const signOut = [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === "Sign out",
    );
    await act(async () => signOut!.click());

    await settled(() => expect(changes).toEqual(["DELETE /session"]));
    expect(button("Stay")).toBeUndefined();
    expect(router.state.location.pathname).not.toBe("/products/7/edit");
  });

  test("a save that ends after the admin left doesn't take them off the next form", async () => {
    let finish = () => {};
    updateAnswer = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(product));
      });
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");
    await save();

    act(() => void router.navigate({ to: "/products/new" }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Leave")).toBeTruthy());
    await act(async () => button("Leave")!.click());
    await settled(() => expect(router.state.location.pathname).toBe("/products/new"));
    await settled(() => expect(document.querySelector("#product-name")).toBeTruthy());
    await fill("product-name", "Keyboard Pro");
    await act(async () => finish());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(router.state.location.pathname).toBe("/products/new");
    expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe("Keyboard Pro");
  });

  test("a value typed but not added yet counts as a change", async () => {
    await openPage("/products/7/edit");

    await fill("product-option-value-0", "Red");

    expect(canSave()).toBe(true);
  });

  test("the skip link moves within the page without asking", async () => {
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");

    await act(() =>
      router.navigate({ to: "/products/$id/edit", params: { id: "7" }, hash: "main-content" }),
    );

    expect(button("Stay")).toBeUndefined();
    expect(router.state.location.hash).toBe("main-content");
  });

  test("archiving waits until the changes are saved, and says so", async () => {
    await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");

    expect(button("Archive product")?.getAttribute("aria-disabled")).toBe("true");
    expect(document.body.textContent).toContain("Save your changes first.");
  });

  test("Save can't be pressed again while Products opens after a save", async () => {
    const router = await openPage("/products/new");
    // Stands for the Products page's code still downloading on a slow connection.
    let openProducts = () => {};
    router.routesById["/_app/products/"].options.loader = () =>
      new Promise<void>((resolve) => (openProducts = resolve));
    await fillNewProduct();

    await save();
    await settled(() => expect(changes).toEqual(["POST /products"]));
    await save();

    expect(changes).toEqual(["POST /products"]);
    expect(saveButton().textContent).toBe("Saving…");
    await act(async () => openProducts());
    await settled(() => expect(router.state.location.pathname).toBe("/products"));
  });

  test("a save of one product doesn't take the admin off the next one", async () => {
    let finish = () => {};
    updateAnswer = () =>
      new Promise((resolve) => {
        finish = () => resolve(Response.json(product));
      });
    const router = await openPage("/products/7/edit");
    await fill("product-name", "Smallwolf Mouse Pro");
    await save();

    // As "Open product" in a toast does, while product 7 is still saving.
    act(() => void router.navigate({ to: "/products/$id/edit", params: { id: "8" } }));
    await act(() => new Promise((resolve) => setTimeout(resolve)));
    await settled(() => expect(button("Leave")).toBeTruthy());
    await act(async () => button("Leave")!.click());
    await settled(() =>
      expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe("Keyboard"),
    );
    expect(saveButton().textContent).not.toBe("Saving…");
    await fill("product-name", "Keyboard Pro");
    await act(async () => finish());
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));

    expect(router.state.location.pathname).toBe("/products/8/edit");
    expect(document.querySelector<HTMLInputElement>("#product-name")?.value).toBe("Keyboard Pro");
  });

  test("Enter in a field doesn't save a product nothing changed in", async () => {
    await openPage("/products/7/edit");

    await act(async () => {
      document
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(changes).toEqual([]);
  });
});
