import { defineConfig } from "orval";

// Generates, from the one API contract:
// - TanStack Query hooks + fetch functions, one file per OpenAPI tag (= module)
// - MSW mock handlers next to them, so screens can be built before the API exists
// Output lands in src/generated/ (gitignored): run `pnpm generate:api-client` from
// the repo root after every change to contracts/openapi.yaml.
export default defineConfig({
  solidTech: {
    input: {
      target: "../../contracts/openapi.yaml",
    },
    output: {
      mode: "tags-split",
      target: "./src/generated/endpoints",
      schemas: "./src/generated/model",
      client: "react-query",
      httpClient: "fetch",
      mock: { generators: [{ type: "msw" }], indexMockFiles: true },
      clean: true,
      override: {
        // Our fetch wrapper: cookies on every request, ProblemDetail errors.
        mutator: { path: "./src/fetcher.ts", name: "customFetch" },
        // The wrapper returns the parsed body, not { data, status, headers }.
        fetch: { includeHttpResponseReturnType: false },
      },
    },
  },
});
