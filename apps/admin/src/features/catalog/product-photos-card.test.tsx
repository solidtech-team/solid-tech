import type { ProductPhoto } from "@solid-tech/api-client";
import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Area } from "react-easy-crop";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import { useProductPhotos } from "@/features/catalog/use-product-photos";
import type { PhotoLinkOption, VariantPhotoSnapshot } from "@/features/catalog/variant-photo-links";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A file named "slow" is read only once the test lets it, as a big camera photo takes a while.
const slowPhoto = vi.hoisted(() => {
  let finish = () => {};
  const read = new Promise<void>((resolve) => (finish = resolve));
  return { read, finish: () => finish() };
});

// The test DOM can't open images; a file named "broken" stands for one a browser can't read.
vi.mock("@/features/catalog/photo-image", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPhoto: async (file: File) => {
    if (file.name.startsWith("slow")) await slowPhoto.read;
    if (file.name.startsWith("broken")) throw new Error("unreadable");
    return file.name.startsWith("small")
      ? { width: 700, height: 900, close: () => {} }
      : { width: 1600, height: 1200, close: () => {} };
  },
  makePhotoFiles: () => Promise.resolve({ large: new Blob(["large"]), small: new Blob(["small"]) }),
}));

// Stands for an admin who dragged the photo: it reports the area they chose as soon as it opens.
const draggedTo = { x: 10, y: 20, width: 700, height: 700 };
vi.mock("react-easy-crop", () => ({
  default: function FakeCropper(props: { onCropAreaChange: (area: Area, pixels: Area) => void }) {
    const report = useRef(props.onCropAreaChange);
    useEffect(() => report.current({ x: 1, y: 2, width: 50, height: 60 }, draggedTo), []);
    return null;
  },
}));

let changes: PhotoChanges;

function Form({
  saved,
  thumbnailId,
  options,
  variants,
}: {
  saved: ProductPhoto[];
  thumbnailId?: number;
  options?: PhotoLinkOption[];
  variants?: VariantPhotoSnapshot[];
}) {
  const photos = useProductPhotos(saved, thumbnailId, options, variants);
  changes = photos.changes;
  return <ProductPhotosCard photos={photos} />;
}

function savedPhotos(count: number): ProductPhoto[] {
  return Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    url: `/media/${index + 1}.webp`,
    smallUrl: `/media/${index + 1}-640.webp`,
  }));
}

let unmount = () => {};

async function renderForm(
  saved: ProductPhoto[],
  thumbnailId?: number,
  options?: PhotoLinkOption[],
  variants?: VariantPhotoSnapshot[],
) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(
      <Form saved={saved} thumbnailId={thumbnailId} options={options} variants={variants} />,
    ),
  );
  unmount = () => act(() => root.unmount());
}

async function pick(...names: string[]) {
  const input = document.querySelector<HTMLInputElement>("input[type=file]")!;
  const files = names.map((name) => new File(["x"], name, { type: "image/jpeg" }));
  Object.defineProperty(input, "files", { configurable: true, value: files });
  await act(async () => {
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function click(element: Element | null | undefined) {
  if (!element) throw new Error("Nothing to click");
  await act(async () => {
    (element as HTMLElement).click();
  });
}

const tiles = () => [...document.querySelectorAll<HTMLElement>("[role=radio]")];
const openPosition = () =>
  tiles().findIndex((tile) => tile.getAttribute("aria-checked") === "true") + 1;
const thumbnailPosition = () =>
  tiles().findIndex((tile) => tile.getAttribute("aria-label")?.includes("thumbnail")) + 1;
const button = (name: string) =>
  [...document.querySelectorAll("button")].find(
    (element) => (element.getAttribute("aria-label") ?? element.textContent) === name,
  );

/** Opens a photo by tapping its tile, then presses one of the buttons for it. */
async function choose(position: number, action: "Use as thumbnail" | "Remove" | "Adjust") {
  await click(tiles()[position - 1]);
  await click(button(action === "Remove" ? `Remove photo ${position}` : action));
}

async function press(key: string) {
  await act(async () => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });
}

function applyButton() {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Apply");
  return button?.disabled ? null : button;
}

beforeEach(() => {
  vi.stubGlobal(
    "URL",
    Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL() {} }),
  );
});

afterEach(() => {
  unmount();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

describe("the Photos card", () => {
  test("a file that can't be used doesn't stop the others", async () => {
    await renderForm([]);
    await pick("one.jpg", "broken.jpg", "two.jpg");

    expect(changes.added).toHaveLength(2);
    expect(document.body.textContent).toContain(
      "broken.jpg: This file can't be used. Pick a JPEG, PNG or WebP.",
    );
  });

  test("takes photos up to 10 and says why the rest are left out", async () => {
    await renderForm(savedPhotos(9));
    await pick("one.jpg", "two.jpg");

    expect(changes.added).toHaveLength(1);
    expect(document.body.textContent).toContain(
      "A product can have up to 10 photos. Remove one to add another.",
    );
    expect(document.body.textContent).toContain("10 of 10");
    expect(button("Add photos")).toBeUndefined();
  });

  test("with no photos, the card is a drop zone that says what the first photo becomes", async () => {
    await renderForm([]);

    expect(tiles()).toHaveLength(0);
    expect(button("Add photos")).toBeDefined();
    expect(document.body.textContent).toContain(
      "The first photo becomes the thumbnail, the one shown in lists.",
    );
  });

  test("one photo opens large as the thumbnail, with no button to make it one", async () => {
    await renderForm(savedPhotos(1), 1);

    expect(openPosition()).toBe(1);
    expect(document.body.textContent).toContain("This one is shown in lists");
    expect(button("Use as thumbnail")).toBeUndefined();
    expect(button("Remove photo 1")).toBeDefined();
  });

  test("the last photo added opens, so it can be checked and adjusted", async () => {
    await renderForm(savedPhotos(2), 1);
    expect(openPosition()).toBe(1);

    await pick("one.jpg", "slow.jpg");
    // The first is ready, the second still coming: the open photo stays put meanwhile.
    expect(tiles()).toHaveLength(3);
    expect(openPosition()).toBe(1);

    await act(async () => slowPhoto.finish());

    expect(openPosition()).toBe(4);
    expect(button("Adjust")).toBeDefined();
  });

  test("the arrow keys move along the tiles and open the photo they reach", async () => {
    await renderForm(savedPhotos(3), 1);
    await act(async () => tiles()[0]!.focus());

    await press("ArrowRight");
    expect(openPosition()).toBe(2);
    expect(document.activeElement).toBe(tiles()[1]);
    await press("ArrowLeft");
    await press("ArrowLeft");
    expect(openPosition()).toBe(3);
    await press("Home");
    expect(openPosition()).toBe(1);
    // Alt+Left is the browser's Back: the tiles leave it alone.
    await act(async () => {
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowLeft", altKey: true, bubbles: true }),
      );
    });
    expect(openPosition()).toBe(1);
    // Only the open tile is a tab stop, so Tab leaves the group in one press.
    expect(tiles().map((tile) => tile.tabIndex)).toEqual([0, -1, -1]);
  });

  test("the thumbnail changes by keyboard and keeps the tiles in their order", async () => {
    await renderForm(savedPhotos(3), 1);
    await act(async () => tiles()[0]!.focus());
    await press("End");
    await act(async () => button("Use as thumbnail")!.focus());
    await click(button("Use as thumbnail"));

    expect(thumbnailPosition()).toBe(3);
    expect(document.body.textContent).toContain("This one is shown in lists");
    expect(tiles().map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Photo 1",
      "Photo 2",
      "Photo 3, thumbnail",
    ]);
    expect(document.activeElement).toBe(tiles()[2]);
    expect(changes.thumbnail?.savedId).toBe(3);
  });

  test("the first photo is the thumbnail until another is picked", async () => {
    await renderForm([]);
    await pick("one.jpg", "two.jpg");
    expect(thumbnailPosition()).toBe(1);
    // Sent too, or another photo would take its place if this one's upload fails at first.
    expect(changes.thumbnail).toBe(changes.added[0]);

    await choose(2, "Use as thumbnail");

    expect(thumbnailPosition()).toBe(2);
    expect(changes.thumbnail).toBe(changes.added[1]);
  });

  test("a saved thumbnail that stays is not sent again", async () => {
    await renderForm(savedPhotos(2), 2);
    await pick("one.jpg");

    expect(thumbnailPosition()).toBe(2);
    expect(changes.thumbnail).toBeUndefined();
  });

  test("a removed photo can be brought back before saving", async () => {
    await renderForm(savedPhotos(3), 2);
    await choose(2, "Remove");

    // It stays open under its veil, and its tile fades.
    expect(openPosition()).toBe(2);
    expect(document.body.textContent).toContain("Removed when you save");
    expect(tiles()[1]?.getAttribute("aria-label")).toBe("Photo 2, removed when you save");
    expect(thumbnailPosition()).toBe(1);
    expect(changes.removedIds).toEqual([2]);

    await click(document.querySelector('[aria-label="Undo removing photo 2"]'));

    expect(thumbnailPosition()).toBe(2);
    expect(changes.removedIds).toEqual([]);
  });

  test("a new photo that is removed is gone at once and never uploaded", async () => {
    await renderForm([]);
    await pick("one.jpg", "two.jpg");
    await choose(1, "Remove");

    expect(changes.added).toHaveLength(1);
    expect(changes.removedIds).toEqual([]);
  });

  test("focus goes to Undo after Remove, back to Remove after Undo, or to the open tile", async () => {
    const focused = () =>
      document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;
    await renderForm(savedPhotos(2), 1);
    await pick("one.jpg");

    await choose(2, "Remove");
    expect(focused()).toBe("Undo removing photo 2");
    await click(document.querySelector('[aria-label="Undo removing photo 2"]'));
    expect(focused()).toBe("Remove photo 2");
    await choose(3, "Remove");
    expect(focused()).toBe("Photo 1, thumbnail");
  });

  test("removing a photo makes room for a new one", async () => {
    await renderForm(savedPhotos(10), 1);
    await choose(4, "Remove");
    await pick("one.jpg");

    expect(changes.added).toHaveLength(1);
  });

  test("a removed photo can't come back once a new one took its place, and says why", async () => {
    await renderForm(savedPhotos(10), 1);
    await choose(4, "Remove");
    await pick("one.jpg");
    const reason = "A product can have up to 10 photos. Remove one to bring this one back.";

    // The new photo opened; the removed one is open again once its tile is tapped.
    await click(tiles()[3]);
    await click(document.querySelector('[aria-label="Undo removing photo 4"]'));
    expect(changes.removedIds).toEqual([4]);
    expect(document.body.textContent).toContain("10 of 10");
    expect(document.body.textContent).toContain(reason);

    await choose(11, "Remove");
    await click(tiles()[3]);
    await click(document.querySelector('[aria-label="Undo removing photo 4"]'));
    expect(changes.removedIds).toEqual([]);
    expect(document.body.textContent).not.toContain(reason);
  });
});

describe("adjusting the crop", () => {
  test("starts centred and uses the square the admin chose", async () => {
    await renderForm([]);
    await pick("one.jpg");
    expect(changes.added[0]?.picked?.crop).toEqual({ x: 200, y: 0, width: 1200, height: 1200 });

    await choose(1, "Adjust");
    await vi.waitFor(() => click(applyButton()));
    await vi.waitFor(() => expect(changes.added[0]?.picked?.crop).toEqual(draggedTo));

    expect(changes.added[0]?.picked?.cropArea).toEqual({ x: 1, y: 2, width: 50, height: 60 });
  });

  test("a photo with a square under 800px gets a warning and is kept", async () => {
    await renderForm([]);
    await pick("one.jpg", "small.jpg");

    expect(changes.added).toHaveLength(2);
    expect(document.body.textContent).toContain(
      "small.jpg: This photo is small and may look blurry. Use a bigger one if you have it.",
    );
    expect(document.body.textContent).not.toContain("one.jpg: This photo is small");
  });

  test("a saved photo can't be adjusted", async () => {
    await renderForm(savedPhotos(1), 1);

    await expect(choose(1, "Adjust")).rejects.toThrow("Nothing to click");
  });
});

describe("linking photos to option values", () => {
  const colorOnly: PhotoLinkOption[] = [{ name: "Color", values: ["Black", "White"] }];
  const colorAndLength: PhotoLinkOption[] = [
    { name: "Color", values: ["Black", "White"] },
    { name: "Length", values: ["1m", "2m"] },
  ];
  const colorLengthVariants: VariantPhotoSnapshot[] = [
    {
      id: 10,
      isActive: true,
      optionValues: [
        { optionName: "Color", value: "Black" },
        { optionName: "Length", value: "1m" },
      ],
      photoIds: [1],
    },
    {
      id: 11,
      isActive: true,
      optionValues: [
        { optionName: "Color", value: "Black" },
        { optionName: "Length", value: "2m" },
      ],
      photoIds: [1],
    },
    {
      id: 12,
      isActive: true,
      optionValues: [
        { optionName: "Color", value: "White" },
        { optionName: "Length", value: "1m" },
      ],
      photoIds: [2],
    },
    {
      id: 13,
      isActive: true,
      optionValues: [
        { optionName: "Color", value: "White" },
        { optionName: "Length", value: "2m" },
      ],
      photoIds: [2],
    },
  ];

  test("shows 'This photo shows for' chips when the product has options, and hides 'Photos follow' with one option", async () => {
    await renderForm(savedPhotos(1), 1, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [],
      },
      {
        id: 2,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [],
      },
    ]);

    expect(document.querySelector("#product-photos-follow")).toBeNull();
    expect(document.body.textContent).toContain("This photo shows for");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");
    expect(changes.variantLinks).toBeUndefined();

    await click(button("White"));
    expect(button("White")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks?.targetsByKey["saved-1"]).toEqual(["White"]);
  });

  test("shows 'Photos follow' with two options, infers the option from saved links, and switches cleanly", async () => {
    await renderForm(savedPhotos(2), 1, colorAndLength, colorLengthVariants);

    const select = document.querySelector<HTMLSelectElement>("#product-photos-follow");
    expect(select?.value).toBe("Color");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");
    expect(changes.variantLinks).toBeUndefined();

    await act(async () => {
      select!.value = "Length";
      select!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(button("1m")).toBeDefined();
    expect(button("2m")).toBeDefined();
    await click(button("1m"));
    expect(changes.variantLinks?.followOption).toBe("Length");
    expect(changes.variantLinks?.targetsByKey["saved-1"]).toEqual(["1m"]);
  });

  test("newly added photos default to All and can be narrowed to a specific color", async () => {
    await renderForm([], undefined, colorOnly, []);
    await pick("white.jpg");

    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks?.targetsByKey[changes.added[0]!.key]).toBe("all");

    await click(button("White"));
    expect(button("All")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks?.targetsByKey[changes.added[0]!.key]).toEqual(["White"]);
  });

  test("removing a linked photo excludes it from saved links and Undo restores its color chips", async () => {
    await renderForm(savedPhotos(2), 1, colorAndLength, colorLengthVariants);

    await click(button("White"));
    expect(changes.variantLinks?.orderedPhotos.map((photo) => photo.savedId)).toEqual([1, 2]);
    expect(changes.variantLinks?.targetsByKey["saved-1"]).toBe("all");

    await choose(1, "Remove");
    expect(changes.removedIds).toEqual([1]);
    expect(changes.variantLinks).toBeUndefined();

    await click(document.querySelector('[aria-label="Undo removing photo 1"]'));
    expect(changes.removedIds).toEqual([]);
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks?.targetsByKey["saved-1"]).toBe("all");
  });

  test("Move left and Move right buttons reorder the open photo and disable at the edges", async () => {
    await renderForm(savedPhotos(3), 1, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [1, 2, 3],
      },
    ]);

    const moveLeft = () => button("Move photo left") as HTMLButtonElement | undefined;
    const moveRight = () => button("Move photo right") as HTMLButtonElement | undefined;
    expect(moveLeft()?.disabled).toBe(true);
    expect(moveRight()?.disabled).toBe(false);

    await click(moveRight());
    expect(openPosition()).toBe(2);
    expect(changes.variantLinks?.orderedPhotos.map((photo) => photo.savedId)).toEqual([2, 1, 3]);
    expect(moveLeft()?.disabled).toBe(false);

    await click(moveRight());
    expect(openPosition()).toBe(3);
    expect(changes.variantLinks?.orderedPhotos.map((photo) => photo.savedId)).toEqual([2, 3, 1]);
    expect(moveRight()?.disabled).toBe(true);
    expect(document.activeElement).toBe(moveLeft());
  });

  test("dragging a tile onto another reorders photos without triggering a file upload", async () => {
    await renderForm(savedPhotos(3), 1, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [1, 2, 3],
      },
    ]);

    const dataTransfer = {
      effectAllowed: "",
      dropEffect: "",
      types: ["text/plain"],
      files: [],
      setData: vi.fn(),
    };
    await act(async () => {
      const start = new Event("dragstart", { bubbles: true, cancelable: true });
      Object.defineProperty(start, "dataTransfer", { value: dataTransfer });
      tiles()[2]!.dispatchEvent(start);

      const over = new Event("dragover", { bubbles: true, cancelable: true });
      Object.defineProperty(over, "dataTransfer", { value: dataTransfer });
      tiles()[0]!.dispatchEvent(over);

      const drop = new Event("drop", { bubbles: true, cancelable: true });
      Object.defineProperty(drop, "dataTransfer", { value: dataTransfer });
      tiles()[0]!.dispatchEvent(drop);
    });

    expect(changes.added).toEqual([]);
    expect(changes.variantLinks?.orderedPhotos.map((photo) => photo.savedId)).toEqual([3, 1, 2]);
  });

  test("notes colors that have no photo of their own under the tiles, not as an error", async () => {
    const threeColors: PhotoLinkOption[] = [
      { name: "Color", values: ["Black", "White", "Gray Orange"] },
    ];
    await renderForm(savedPhotos(2), 1, threeColors, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [1],
      },
      {
        id: 2,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [2],
      },
      {
        id: 3,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Gray Orange" }],
        photoIds: [],
      },
    ]);

    expect(document.body.textContent).toContain("Gray Orange has no photo yet.");
    expect(document.querySelector('[role="alert"]')).toBeNull();

    await pick("gray-orange.jpg");
    // New photo defaults to All, which still isn't Gray Orange's own photo.
    expect(document.body.textContent).toContain("Gray Orange has no photo yet.");

    await click(button("Gray Orange"));
    expect(document.body.textContent).not.toContain("has no photo yet.");
  });

  test("removing the thumbnail falls back to the oldest remaining saved photo, not the first tile in display order", async () => {
    const photos: ProductPhoto[] = [
      { id: 50, url: "/media/50.webp", smallUrl: "/media/50-640.webp" },
      { id: 51, url: "/media/51.webp", smallUrl: "/media/51-640.webp" },
      { id: 52, url: "/media/52.webp", smallUrl: "/media/52-640.webp" },
    ];
    await renderForm(photos, 50, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [52, 51, 50],
      },
    ]);

    // Display order is 52 (tile 1), 51 (tile 2), 50 (tile 3, thumbnail).
    expect(thumbnailPosition()).toBe(3);

    await choose(3, "Remove");

    // API hands the thumbnail to 51 (lowest remaining savedId), which sits at tile 2.
    expect(thumbnailPosition()).toBe(2);
    expect(changes.thumbnail).toBeUndefined();
  });

  test("unlinked photos hide move arrows and cannot be dragged until linked, and arrows skip unlinked photos", async () => {
    await renderForm(savedPhotos(3), 1, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [1, 3],
      },
      {
        id: 2,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [],
      },
    ]);

    const moveLeft = () => button("Move photo left") as HTMLButtonElement | undefined;
    const moveRight = () => button("Move photo right") as HTMLButtonElement | undefined;

    // Tiles are [photo 1 (linked), photo 3 (linked), photo 2 (unlinked)] per orderSavedPhotos.
    // Open photo 2 (unlinked, at tile 3): move buttons hidden and tile not draggable.
    await click(tiles()[2]);
    expect(moveLeft()).toBeUndefined();
    expect(moveRight()).toBeUndefined();
    expect(tiles()[2]!.getAttribute("draggable")).toBe("false");
    expect(tiles()[0]!.getAttribute("draggable")).toBe("true");
    expect(tiles()[1]!.getAttribute("draggable")).toBe("true");

    // Pressing All links photo 2, bringing the move arrows and draggability back.
    await click(button("All"));
    expect(moveLeft()?.disabled).toBe(false);
    expect(moveRight()?.disabled).toBe(true);
    expect(tiles()[2]!.getAttribute("draggable")).toBe("true");

    // Unlink photo 2 again by clicking Black twice (All -> Black -> []).
    await click(button("Black"));
    await click(button("Black"));
    expect(moveLeft()).toBeUndefined();
    expect(tiles()[2]!.getAttribute("draggable")).toBe("false");

    // Open photo 1 (tile 1, linked): moving right skips any unlinked photo and lands after photo 3.
    await click(tiles()[0]);
    expect(moveLeft()?.disabled).toBe(true);
    expect(moveRight()?.disabled).toBe(false);
    await click(moveRight());
    expect(moveLeft()?.disabled).toBe(false);
    expect(moveRight()?.disabled).toBe(true);
    expect(changes.variantLinks?.orderedPhotos.map((photo) => photo.savedId)).toEqual([3, 1, 2]);
  });

  test("pressing All on one of two unlinked photos immediately shows disabled move arrows", async () => {
    await renderForm(savedPhotos(2), 1, colorOnly, [
      {
        id: 1,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "Black" }],
        photoIds: [],
      },
      {
        id: 2,
        isActive: true,
        optionValues: [{ optionName: "Color", value: "White" }],
        photoIds: [],
      },
    ]);

    const moveLeft = () => button("Move photo left") as HTMLButtonElement | undefined;
    const moveRight = () => button("Move photo right") as HTMLButtonElement | undefined;

    expect(moveLeft()).toBeUndefined();
    expect(moveRight()).toBeUndefined();
    expect(tiles()[0]!.getAttribute("draggable")).toBe("false");

    await click(button("All"));
    expect(moveLeft()?.disabled).toBe(true);
    expect(moveRight()?.disabled).toBe(true);
    expect(tiles()[0]!.getAttribute("draggable")).toBe("true");
  });

  test("switching 'Photos follow' to another option and back restores the original picks without dirtying Save", async () => {
    const variantsWithSharedAll: VariantPhotoSnapshot[] = colorLengthVariants.map((variant) => ({
      ...variant,
      photoIds: [...variant.photoIds, 3],
    }));
    await renderForm(savedPhotos(3), 1, colorAndLength, variantsWithSharedAll);

    const select = document.querySelector<HTMLSelectElement>("#product-photos-follow")!;
    expect(select.value).toBe("Color");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks).toBeUndefined();

    // Switch to Length: photo 1 (Black) clears, saved photo 3 (All) stays All.
    await act(async () => {
      select.value = "Length";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("false");
    await click(tiles()[2]);
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");

    // Pick 1m for photo 1 under Length.
    await click(tiles()[0]);
    await click(button("1m"));
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");
    expect(changes.variantLinks?.followOption).toBe("Length");

    // Switch back to Color: original Black/White/All picks return and Save turns back off.
    await act(async () => {
      select.value = "Color";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("true");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");
    expect(changes.variantLinks).toBeUndefined();

    // Switching back to Length remembers the 1m pick made earlier.
    await act(async () => {
      select.value = "Length";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(button("1m")?.getAttribute("aria-pressed")).toBe("true");

    // A newly added photo narrowed under Length starts empty (unpicked) when switching to Color.
    await pick("extra.jpg");
    expect(button("All")?.getAttribute("aria-pressed")).toBe("true");
    await click(button("2m"));
    expect(button("2m")?.getAttribute("aria-pressed")).toBe("true");

    await act(async () => {
      select.value = "Color";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(button("All")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("Black")?.getAttribute("aria-pressed")).toBe("false");
    expect(button("White")?.getAttribute("aria-pressed")).toBe("false");
  });
});
