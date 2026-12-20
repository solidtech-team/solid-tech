import { describe, expect, test } from "vite-plus/test";
import { centredSquare, readPhoto } from "@/features/catalog/photo-image";

describe("centredSquare", () => {
  test("takes the middle of a landscape or portrait photo", () => {
    expect(centredSquare(4000, 3000)).toEqual({ x: 500, y: 0, width: 3000, height: 3000 });
    expect(centredSquare(3000, 4000)).toEqual({ x: 0, y: 500, width: 3000, height: 3000 });
  });

  test("keeps all of a square photo", () => {
    expect(centredSquare(800, 800)).toEqual({ x: 0, y: 0, width: 800, height: 800 });
  });
});

describe("readPhoto", () => {
  test("refuses types we don't store, even ones a browser could open", async () => {
    const gif = new File(["GIF89a"], "mouse.gif", { type: "image/gif" });
    await expect(readPhoto(gif)).rejects.toThrow("image/gif");
  });
});
