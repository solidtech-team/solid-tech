import { defineConfig } from "orval";

// Generates, from the one API contract:
// - TanStack Query hooks + fetch functions, one file per OpenAPI tag (= module)
// - MSW mock handlers next to them, so screens can be built before the API exists
// - Zod 4 schemas for every body, param and response (`@solid-tech/api-client/zod`),
//   so forms and search params validate against the same contract as the API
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
  solidTechZod: {
    input: {
      target: "../../contracts/openapi.yaml",
    },
    output: {
      mode: "tags-split",
      target: "./src/generated/zod",
      client: "zod",
      fileExtension: ".zod.ts",
      clean: true,
      override: {
        // Pinned so the output doesn't change with whatever zod a consumer installs.
        // Reusable schemas: one named schema per components/schemas entry.
        zod: { version: 4, generateReusableSchemas: true },
      },
    },
  },
});
