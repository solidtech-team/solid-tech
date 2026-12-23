import type { ProductPhoto } from "@solid-tech/api-client";
import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Area } from "react-easy-crop";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import { useProductPhotos } from "@/features/catalog/use-product-photos";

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

function Form({ saved, thumbnailId }: { saved: ProductPhoto[]; thumbnailId?: number }) {
  const photos = useProductPhotos(saved, thumbnailId);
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

async function renderForm(saved: ProductPhoto[], thumbnailId?: number) {
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Form saved={saved} thumbnailId={thumbnailId} />));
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
