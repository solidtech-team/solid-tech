import { ApiError } from "@solid-tech/api-client";
import { describe, expect, it } from "vite-plus/test";
import { isSignedOut, safeRedirect } from "./session-redirect";

describe("safeRedirect", () => {
  it("goes back to the page the person asked for", () => {
    expect(safeRedirect("/orders")).toBe("/orders");
    expect(safeRedirect("/products/categories?tab=archived")).toBe(
      "/products/categories?tab=archived",
    );
  });

  it("goes to the Overview for anything outside the app", () => {
    for (const target of [
      undefined,
      "",
      "https://evil.example",
      "//evil.example",
      "/\\evil.example",
      "orders",
    ]) {
      expect(safeRedirect(target)).toBe("/");
    }
  });

  it("never sends the person back to the login page", () => {
    expect(safeRedirect("/login")).toBe("/");
    expect(safeRedirect("/login?redirect=%2Forders")).toBe("/");
  });
});

describe("isSignedOut", () => {
  it("is true only for 401 UNAUTHENTICATED", () => {
    expect(isSignedOut(new ApiError(401, { status: 401, code: "UNAUTHENTICATED" }))).toBe(true);
    expect(isSignedOut(new ApiError(401, { status: 401, code: "INVALID_CREDENTIALS" }))).toBe(
      false,
    );
    expect(isSignedOut(new ApiError(403, { status: 403, code: "FORBIDDEN" }))).toBe(false);
    expect(isSignedOut(new TypeError("Failed to fetch"))).toBe(false);
  });
});
