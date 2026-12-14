import { describe, expect, it } from "vite-plus/test";
import { withCsrf } from "./fetcher";

const cookies = "theme=dark; XSRF-TOKEN=abc%3D123; other=1";

describe("withCsrf", () => {
  it("sends the XSRF-TOKEN cookie as X-XSRF-TOKEN on requests that change something", () => {
    for (const method of ["POST", "patch", "PUT", "DELETE"]) {
      const headers = new Headers(withCsrf({ method }, cookies));
      expect(headers.get("X-XSRF-TOKEN")).toBe("abc=123");
    }
  });

  it("keeps the request's own headers", () => {
    const headers = new Headers(
      withCsrf({ method: "POST", headers: { "Content-Type": "application/json" } }, cookies),
    );
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-XSRF-TOKEN")).toBe("abc=123");
  });

  it("leaves reads alone", () => {
    const own = { Accept: "application/json" };
    expect(withCsrf({ headers: own }, cookies)).toBe(own);
    expect(withCsrf({ method: "HEAD", headers: own }, cookies)).toBe(own);
  });

  it("adds nothing when there is no cookie yet", () => {
    expect(withCsrf({ method: "POST" }, "theme=dark")).toBeUndefined();
  });
});
