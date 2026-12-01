// MSW mock handlers for every endpoint in the contract, for building screens before the
// API exists: `import { getPlatformMock } from "@solid-tech/api-client/mocks"` (one per tag).
// Needs `msw` and `@faker-js/faker` in the app that imports it.
export * from "./generated/endpoints/index.msw";
