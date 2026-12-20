import type { ProductPhoto } from "@solid-tech/api-client";
import { act, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import type { Area } from "react-easy-crop";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import { useProductPhotos } from "@/features/catalog/use-product-photos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The test DOM can't open images; a file named "broken" stands for one a browser can't read.
vi.mock("@/features/catalog/photo-image", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  readPhoto: (file: File) =>
    file.name.startsWith("broken")
      ? Promise.reject(new Error("unreadable"))
      : Promise.resolve(
          file.name.startsWith("small")
            ? { width: 700, height: 900, close: () => {} }
            : { width: 1600, height: 1200, close: () => {} },
        ),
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

async function choose(position: number, item: string) {
  await click(document.querySelector(`[aria-label="Options for photo ${position}"]`));
  const items = [...document.querySelectorAll("[role=menuitem]")];
  await click(items.find((element) => element.textContent === item));
}

function applyButton() {
  const button = [...document.querySelectorAll("button")].find((b) => b.textContent === "Apply");
  return button?.disabled ? null : button;
}

const tiles = () => [...document.querySelectorAll("li")];
const thumbnailPosition = () =>
  tiles().findIndex((li) => li.textContent?.includes("Thumbnail")) + 1;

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
    expect(document.body.textContent).not.toContain("Add photos");
  });

  test("the first photo is the thumbnail until another is picked", async () => {
    await renderForm([]);
    await pick("one.jpg", "two.jpg");
    expect(thumbnailPosition()).toBe(1);
    // Sent too, or another photo would take its place if this one's upload fails at first.
    expect(changes.thumbnail).toBe(changes.added[0]);

    await choose(2, "Make thumbnail");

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

    expect(tiles()[1]?.textContent).toContain("Removed when you save");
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

  test("focus stays on the photo after Remove and Undo, or goes to Add photos", async () => {
    const focused = () =>
      document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent;
    await renderForm(savedPhotos(2), 1);
    await pick("one.jpg");

    await choose(2, "Remove");
    expect(focused()).toBe("Undo removing photo 2");
    await click(document.querySelector('[aria-label="Undo removing photo 2"]'));
    expect(focused()).toBe("Options for photo 2");
    await choose(3, "Remove");
    expect(focused()).toBe("Add photos");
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

    await click(document.querySelector('[aria-label="Undo removing photo 4"]'));
    expect(changes.removedIds).toEqual([4]);
    expect(document.body.textContent).toContain("10 of 10");
    expect(document.body.textContent).toContain(reason);

    await choose(11, "Remove");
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
