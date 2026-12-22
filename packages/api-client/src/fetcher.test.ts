import { describe, expect, it } from "vite-plus/test";
import { resolveApiUrl, withCsrf } from "./fetcher";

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

describe("resolveApiUrl", () => {
  it("keeps absolute URLs unchanged", () => {
    expect(resolveApiUrl("https://api.example.com/api/v1/public/ping", "http://localhost:8080")).toBe(
      "https://api.example.com/api/v1/public/ping",
    );
  });

  it("prefixes relative paths with the server base URL without double slashes", () => {
    expect(resolveApiUrl("/api/v1/public/products/mouse", "http://localhost:8081/")).toBe(
      "http://localhost:8081/api/v1/public/products/mouse",
    );
  });

  it("uses API_URL when running without window", () => {
    const previous = process.env.API_URL;
    process.env.API_URL = "http://127.0.0.1:9090";
    try {
      expect(resolveApiUrl("/api/v1/public/ping")).toBe("http://127.0.0.1:9090/api/v1/public/ping");
    } finally {
      if (previous === undefined) delete process.env.API_URL;
      else process.env.API_URL = previous;
    }
  });
});
