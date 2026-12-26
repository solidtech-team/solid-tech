import { Toaster, toast } from "@solid-tech/ui/components/sonner";
import { QueryClient } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { PhotoChanges, SavedVariantForPhotos } from "@/features/catalog/save-photos";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import type { FormPhoto } from "@/features/catalog/use-product-photos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openProduct = vi.fn();
/** Every change sent to the API, in order. */
let calls: string[];
/**
 * How the API answers each change in turn; anything after the list succeeds. "lost" saves the
 * photo, but the connection drops before the answer arrives.
 */
let answers: ("ok" | "offline" | "lost" | Response)[];
/** The small size of each photo the API has, by id. */
let stored: Map<number, Blob>;
/** Current saved photo ids per variant id on the fake server. */
let storedVariantPhotos: Map<number, number[]>;
let unmount = () => {};

beforeEach(async () => {
  calls = [];
  answers = [];
  stored = new Map();
  storedVariantPhotos = new Map();
  let nextId = 50;
  vi.stubGlobal("fetch", (url: string, init: RequestInit = {}) => {
    if ((init.method ?? "GET") === "GET") return Promise.resolve(read(url));
    const body = typeof init.body === "string" ? ` ${init.body}` : "";
    calls.push(`${init.method} ${url.replace(/^.*staff\/products\/7/, "")}${body}`);
    const answer = answers.shift() ?? "ok";
    if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
    if (answer instanceof Response) return Promise.resolve(answer);
    if (init.method !== "POST") {
      if (
        init.method === "PUT" &&
        url.endsWith("/variant-photos") &&
        typeof init.body === "string"
      ) {
        const parsed = JSON.parse(init.body) as {
          variants: Array<{ variantId: number; photoIds: number[] }>;
        };
        for (const entry of parsed.variants) {
          storedVariantPhotos.set(entry.variantId, [...entry.photoIds]);
        }
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    const id = nextId++;
    stored.set(id, (init.body as FormData).get("small") as Blob);
    if (answer === "lost") return Promise.reject(new TypeError("Failed to fetch"));
    return Promise.resolve(Response.json({ id, url: "/a", smallUrl: "/b" }, { status: 201 }));
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Toaster />));
  unmount = () => act(() => root.unmount());
});

afterEach(async () => {
  unmount();
  await act(async () => void toast.dismiss());
  vi.unstubAllGlobals();
  openProduct.mockReset();
  document.body.innerHTML = "";
});

function read(url: string): Response {
  const file = /^\/media\/(\d+)-640$/.exec(url);
  if (file) return new Response(stored.get(Number(file[1])));
  const photos = [...stored.keys()].map((id) => ({ id, url: "", smallUrl: `/media/${id}-640` }));
  const variants = [...storedVariantPhotos.entries()].map(([id, photoIds]) => ({ id, photoIds }));
  return Response.json({ id: 7, photos, variants, archivedVariants: [] });
}

function newPhoto(key: string): FormPhoto {
  const blob = new Blob([key]);
  const crop = { x: 0, y: 0, width: 1600, height: 1600 };
  return {
    key,
    src: "blob:x",
    picked: { file: new File([key], `${key}.jpg`), files: { large: blob, small: blob }, crop },
  };
}

function save(changes: Partial<PhotoChanges>, variants: SavedVariantForPhotos[] = []) {
  return act(() =>
    savePhotosInBackground({
      productId: 7,
      changes: { removedIds: [], added: [], ...changes },
      variants,
      queryClient: new QueryClient(),
      openProduct,
    }),
  );
}

const toastText = () => document.querySelector("[data-sonner-toast]")?.textContent ?? "";
const toastButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>("[data-sonner-toast] button")].find(
    (button) => button.textContent === label,
  );

function leavingIsStopped(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("savePhotosInBackground", () => {
  test("sends nothing and shows nothing when no photo changed", async () => {
    await save({});

    expect(calls).toEqual([]);
    expect(toastText()).toBe("");
  });

  test("removes first, then uploads in order, then sets a new photo as the thumbnail", async () => {
    const second = newPhoto("second");
    await save({ removedIds: [2], added: [newPhoto("first"), second], thumbnail: second });

    expect(calls).toEqual([
      "DELETE /photos/2",
      "POST /photos",
      "POST /photos",
      'PUT /thumbnail {"photoId":51}',
    ]);
    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
  });

  test("one failed photo doesn't stop the others, and Try again sends only that one", async () => {
    answers = ["ok", "offline", "ok"];
    await save({ added: [newPhoto("a"), newPhoto("b"), newPhoto("c")] });

    expect(calls).toHaveLength(3);
    await vi.waitFor(() => expect(toastText()).toContain("1 of 3 photos didn't upload."));
    expect(toastText()).toContain("Couldn't reach Solid Tech. Check the Wi-Fi, then try again.");

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual(["POST /photos"]);
    expect(toastButton("Try again")).toBeUndefined();
  });

  test("a thumbnail whose upload failed is set once the retry uploads it", async () => {
    const photo = newPhoto("a");
    answers = ["offline"];
    await save({ added: [photo], thumbnail: photo });
    await vi.waitFor(() => expect(toastText()).toContain("The photo didn't upload."));
    expect(calls).toEqual(["POST /photos"]);

    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() =>
      expect(calls).toEqual(["POST /photos", "POST /photos", 'PUT /thumbnail {"photoId":50}']),
    );
  });

  test("a photo that was saved although its answer got lost is not uploaded twice", async () => {
    const lost = newPhoto("b");
    answers = ["ok", "lost"];
    await save({ added: [newPhoto("a"), lost], thumbnail: lost });
    await vi.waitFor(() => expect(toastText()).toContain("1 of 2 photos didn't upload."));

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual(['PUT /thumbnail {"photoId":51}']);
    expect(stored.size).toBe(2);
  });

  test("a failure is a warning with a Wi-Fi icon only when the API can't be reached", async () => {
    const look = () => ({
      type: document.querySelector("[data-sonner-toast]")?.getAttribute("data-type"),
      wifi: document.querySelector("[data-sonner-toast] .lucide-wifi") !== null,
    });
    answers = [
      "offline",
      Response.json({ status: 409, code: "PHOTO_LIMIT_REACHED" }, { status: 409 }),
    ];
    await save({ added: [newPhoto("a")] });
    await vi.waitFor(() => expect(look()).toEqual({ type: "warning", wifi: true }));

    await act(async () => toastButton("Try again")?.click());
    await vi.waitFor(() => expect(look()).toEqual({ type: "error", wifi: false }));

    await act(async () => toastButton("Try again")?.click());
    await vi.waitFor(() => expect(look()).toEqual({ type: "success", wifi: false }));
  });

  test("a photo another admin already removed counts as removed", async () => {
    answers = [
      new Response(JSON.stringify({ status: 404, code: "NOT_FOUND" }), {
        status: 404,
        headers: { "Content-Type": "application/problem+json" },
      }),
    ];
    await save({ removedIds: [2] });

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
  });

  test("Open product goes to the product", async () => {
    answers = ["offline"];
    await save({ removedIds: [2] });
    await vi.waitFor(() => expect(toastText()).toContain("Some photo changes didn't save."));

    await act(async () => toastButton("Open product")?.click());

    expect(openProduct).toHaveBeenCalledOnce();
  });

  test("the browser asks before the tab closes only while photos are being saved", async () => {
    expect(leavingIsStopped()).toBe(false);

    const saving = save({ added: [newPhoto("a")] });
    expect(leavingIsStopped()).toBe(true);
    await saving;

    expect(leavingIsStopped()).toBe(false);
  });

  test("links uploaded and saved photos right away even when one upload fails, and completes the rest on Try again", async () => {
    const black = newPhoto("black");
    const white = newPhoto("white");
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
    ];
    const formOptions = [{ name: "Color", values: ["Black", "White"] }];
    // black uploads (50), white fails offline, initial PUT links photo 50 right away.
    answers = ["ok", "offline", "ok"];

    await save(
      {
        added: [black, white],
        variantLinks: {
          orderedPhotos: [{ key: black.key }, { key: white.key }],
          targetsByKey: { [black.key]: ["Black"], [white.key]: ["White"] },
          followOption: "Color",
          formOptions,
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toContain("1 of 2 photos didn't upload."));
    expect(calls).toEqual([
      "POST /photos",
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50]},{"variantId":11,"photoIds":[]}]}',
    ]);

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50]},{"variantId":11,"photoIds":[51]}]}',
    ]);
  });

  test("prunes a photo another admin deleted on 404 NOT_FOUND and retries variant photo links", async () => {
    // Only photo 2 still exists on the server; photo 1 was deleted by another admin.
    stored.set(2, new Blob(["2"]));
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
    ];
    answers = [
      new Response(JSON.stringify({ status: 404, code: "NOT_FOUND" }), {
        status: 404,
        headers: { "Content-Type": "application/problem+json" },
      }),
    ];

    await save(
      {
        variantLinks: {
          orderedPhotos: [
            { key: "saved-1", savedId: 1 },
            { key: "saved-2", savedId: 2 },
          ],
          targetsByKey: { "saved-1": ["Black"], "saved-2": ["White"] },
          followOption: "Color",
          formOptions: [{ name: "Color", values: ["Black", "White"] }],
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[1]},{"variantId":11,"photoIds":[2]}]}',
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[]},{"variantId":11,"photoIds":[2]}]}',
    ]);
  });

  test("Try again only adds the missing photo without overwriting newer links saved meanwhile", async () => {
    const added = newPhoto("c");
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
    ];
    const formOptions = [{ name: "Color", values: ["Black", "White"] }];
    // Upload fails offline; initial PUT links existing photos 1 and 2.
    answers = ["offline", "ok"];

    await save(
      {
        added: [added],
        variantLinks: {
          orderedPhotos: [
            { key: "saved-1", savedId: 1 },
            { key: "saved-2", savedId: 2 },
            { key: added.key },
          ],
          targetsByKey: { "saved-1": ["Black"], "saved-2": ["White"], [added.key]: "all" },
          followOption: "Color",
          formOptions,
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toContain("The photo didn't upload."));
    expect(storedVariantPhotos.get(10)).toEqual([1]);
    expect(storedVariantPhotos.get(11)).toEqual([2]);

    // Meanwhile, the admin moved photo 1 from Black to White.
    storedVariantPhotos.set(10, []);
    storedVariantPhotos.set(11, [1, 2]);

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50]},{"variantId":11,"photoIds":[1,2,50]}]}',
    ]);
  });

  test("Try again inserts the missing photo in its picked position when nothing else changed", async () => {
    const first = newPhoto("first");
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
    ];
    const formOptions = [{ name: "Color", values: ["Black"] }];
    answers = ["offline", "ok"];

    await save(
      {
        added: [first],
        variantLinks: {
          orderedPhotos: [{ key: first.key }, { key: "saved-1", savedId: 1 }],
          targetsByKey: { [first.key]: ["Black"], "saved-1": ["Black"] },
          followOption: "Color",
          formOptions,
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toContain("The photo didn't upload."));

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50,1]}]}',
    ]);
  });

  test("when the retry upload succeeds but its links PUT fails, a third Try again still adds only the new photo", async () => {
    const added = newPhoto("c");
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
    ];
    const formOptions = [{ name: "Color", values: ["Black", "White"] }];
    // First try: upload fails, initial PUT succeeds.
    // Second try: upload succeeds (50), retry PUT fails offline.
    // Third try: PUT succeeds.
    answers = ["offline", "ok", "ok", "offline", "ok"];

    await save(
      {
        added: [added],
        variantLinks: {
          orderedPhotos: [
            { key: "saved-1", savedId: 1 },
            { key: "saved-2", savedId: 2 },
            { key: added.key },
          ],
          targetsByKey: { "saved-1": ["Black"], "saved-2": ["White"], [added.key]: "all" },
          followOption: "Color",
          formOptions,
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toContain("The photo didn't upload."));
    // Newer links saved meanwhile.
    storedVariantPhotos.set(10, []);
    storedVariantPhotos.set(11, [1, 2]);

    // Second try: upload succeeds, PUT fails.
    calls = [];
    await act(async () => toastButton("Try again")?.click());
    await vi.waitFor(() => expect(toastText()).toContain("Some photo changes didn't save."));
    expect(calls).toEqual([
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50]},{"variantId":11,"photoIds":[1,2,50]}]}',
    ]);

    // Third try: does not upload again, still merges photo 50 into current links.
    calls = [];
    await act(async () => toastButton("Try again")?.click());
    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[50]},{"variantId":11,"photoIds":[1,2,50]}]}',
    ]);
  });

  test("when the only photo is new and its first upload fails, Try again merges it into links saved meanwhile", async () => {
    const black = newPhoto("black");
    const variants: SavedVariantForPhotos[] = [
      { id: 10, optionValues: [{ optionName: "Color", value: "Black" }] },
      { id: 11, optionValues: [{ optionName: "Color", value: "White" }] },
    ];
    const formOptions = [{ name: "Color", values: ["Black", "White"] }];
    // First try: the only photo fails upload (no initial PUT is sent).
    answers = ["offline", "ok", "ok"];

    await save(
      {
        added: [black],
        variantLinks: {
          orderedPhotos: [{ key: black.key }],
          targetsByKey: { [black.key]: ["Black"] },
          followOption: "Color",
          formOptions,
        },
      },
      variants,
    );

    await vi.waitFor(() => expect(toastText()).toContain("The photo didn't upload."));
    expect(calls).toEqual(["POST /photos"]);

    // Meanwhile Black gets photo 1 and White gets photo 2.
    storedVariantPhotos.set(10, [1]);
    storedVariantPhotos.set(11, [2]);

    calls = [];
    await act(async () => toastButton("Try again")?.click());

    await vi.waitFor(() => expect(toastText()).toBe("Photos saved."));
    expect(calls).toEqual([
      "POST /photos",
      'PUT /variant-photos {"variants":[{"variantId":10,"photoIds":[1,50]},{"variantId":11,"photoIds":[2]}]}',
    ]);
  });
});
