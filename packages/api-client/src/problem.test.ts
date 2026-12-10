import { describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "./fetcher";
import { applyFieldErrors, fieldErrors, problemOf, toFormPath } from "./problem";

const validationFailed = new ApiError(400, {
  title: "Bad Request",
  status: 400,
  code: "VALIDATION_FAILED",
  errors: [
    { field: "name", message: "Enter a name." },
    { field: "name", message: "Enter a name of 2 to 80 characters." },
    { field: "variants[1].price", message: "Enter a price above 0." },
  ],
});

describe("toFormPath", () => {
  it("turns list indexes into React Hook Form dots", () => {
    expect(toFormPath("name")).toBe("name");
    expect(toFormPath("variants[1].price")).toBe("variants.1.price");
    expect(toFormPath("bundles[0].items[2].quantity")).toBe("bundles.0.items.2.quantity");
  });
});

describe("problemOf", () => {
  it("reads the problem from an ApiError", () => {
    expect(problemOf(validationFailed)?.code).toBe("VALIDATION_FAILED");
  });

  it("is undefined for anything that isn't a problem", () => {
    expect(problemOf(new TypeError("Failed to fetch"))).toBeUndefined();
    expect(problemOf(new ApiError(502, "<html>Bad gateway</html>"))).toBeUndefined();
    expect(problemOf(new ApiError(500, { message: "no code" }))).toBeUndefined();
  });
});

describe("fieldErrors", () => {
  it("keeps the first message per field, with form paths", () => {
    expect(fieldErrors(validationFailed)).toEqual([
      { name: "name", message: "Enter a name." },
      { name: "variants.1.price", message: "Enter a price above 0." },
    ]);
  });

  it("is empty without field messages", () => {
    const notFound = new ApiError(404, { title: "Not Found", status: 404, code: "NOT_FOUND" });
    expect(fieldErrors(notFound)).toEqual([]);
    expect(fieldErrors(new Error("offline"))).toEqual([]);
  });

  it("skips malformed entries", () => {
    const odd = new ApiError(400, {
      code: "VALIDATION_FAILED",
      errors: [null, { field: "name" }, { field: "phone", message: "Too short." }],
    });
    expect(fieldErrors(odd)).toEqual([{ name: "phone", message: "Too short." }]);
  });
});

describe("applyFieldErrors", () => {
  it("sets each message on its field and returns them", () => {
    const setError = vi.fn();
    const applied = applyFieldErrors(validationFailed, setError);
    expect(setError.mock.calls).toEqual([
      ["name", { type: "server", message: "Enter a name." }],
      ["variants.1.price", { type: "server", message: "Enter a price above 0." }],
    ]);
    expect(applied).toHaveLength(2);
  });

  it("sets nothing for an error without field messages", () => {
    const setError = vi.fn();
    expect(applyFieldErrors(new ApiError(409, { code: "INSUFFICIENT_STOCK" }), setError)).toEqual(
      [],
    );
    expect(setError).not.toHaveBeenCalled();
  });
});
