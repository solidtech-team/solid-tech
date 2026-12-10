// Public entry point: `import { usePing, type Ping } from "@solid-tech/api-client"`.
// Everything under ./generated is rebuilt from contracts/openapi.yaml on `pnpm install`
// and by `pnpm generate:api-client`; never edit it by hand.
export * from "./generated/endpoints";
export * from "./generated/model";
export { ApiError } from "./fetcher";
export {
  applyFieldErrors,
  fieldErrors,
  problemNotice,
  problemOf,
  toFormPath,
  type FormFieldError,
} from "./problem";
export {
  offlineNotice,
  problemMessages,
  unexpectedFormNotice,
  unexpectedNotice,
  type ProblemNotice,
} from "./problem-messages";
