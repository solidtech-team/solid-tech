import { Toaster, toast } from "@solid-tech/ui/components/sonner";
import { QueryClient } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import type { FormPhoto } from "@/features/catalog/use-product-photos";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const openProduct = vi.fn();
let calls: string[];
/** How the API answers each call in turn; anything after the list succeeds. */
let answers: ("ok" | "offline" | Response)[];
let unmount = () => {};

beforeEach(async () => {
  calls = [];
  answers = [];
  let nextId = 50;
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const body = typeof init.body === "string" ? ` ${init.body}` : "";
    calls.push(`${init.method} ${url.replace(/^.*staff\/products\/7/, "")}${body}`);
    const answer = answers.shift() ?? "ok";
    if (answer === "offline") return Promise.reject(new TypeError("Failed to fetch"));
    if (answer !== "ok") return Promise.resolve(answer);
    return Promise.resolve(
      init.method === "POST"
        ? Response.json({ id: nextId++, url: "/a", smallUrl: "/b" }, { status: 201 })
        : new Response(null, { status: 204 }),
    );
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(<Toaster />));
  unmount = () => act(() => root.unmount());
});

afterEach(async () => {
  await act(async () => void toast.dismiss());
  unmount();
  vi.unstubAllGlobals();
  openProduct.mockReset();
  document.body.innerHTML = "";
});

function newPhoto(key: string): FormPhoto {
  const blob = new Blob([key]);
  const crop = { x: 0, y: 0, width: 1600, height: 1600 };
  return {
    key,
    src: "blob:x",
    picked: { file: new File([key], `${key}.jpg`), files: { large: blob, small: blob }, crop },
  };
}

function save(changes: Partial<PhotoChanges>) {
  return act(() =>
    savePhotosInBackground({
      productId: 7,
      changes: { removedIds: [], added: [], ...changes },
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
});
