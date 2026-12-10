// Reading the server's RFC 9457 ProblemDetail out of an error thrown by a generated hook.
// Field messages (code VALIDATION_FAILED) are written by us on the server in plain English,
// so a form shows them as they are. Every other problem is shown through its code, with the
// message from problem-messages.ts; the server's `detail` is never shown to people.

import { ApiError } from "./fetcher";
import type { ProblemDetail, ProblemFieldError } from "./generated/model";
import {
  offlineNotice,
  problemMessages,
  unexpectedFormNotice,
  unexpectedNotice,
  type ProblemNotice,
} from "./problem-messages";

/** The ProblemDetail the server sent with this error, or undefined (network failure, not JSON). */
export function problemOf(error: unknown): ProblemDetail | undefined {
  if (!(error instanceof ApiError)) return undefined;
  const problem = error.problem;
  if (typeof problem !== "object" || problem === null) return undefined;
  return typeof (problem as ProblemDetail).code === "string"
    ? (problem as ProblemDetail)
    : undefined;
}

/** One wrong field, named the way React Hook Form names it (`variants.0.price`). */
export interface FormFieldError {
  name: string;
  message: string;
}

/** The server's field path as a React Hook Form path: `variants[0].price` → `variants.0.price`. */
export function toFormPath(field: string): string {
  return field.replace(/\[(\w+)\]/g, ".$1");
}

/** Each wrong field in a VALIDATION_FAILED problem, first message per field; [] otherwise. */
export function fieldErrors(error: unknown): FormFieldError[] {
  const entries = problemOf(error)?.errors;
  if (!Array.isArray(entries)) return [];
  const byName = new Map<string, string>();
  for (const entry of entries as unknown[]) {
    if (!isFieldError(entry)) continue;
    const name = toFormPath(entry.field);
    if (!byName.has(name)) byName.set(name, entry.message);
  }
  return [...byName].map(([name, message]) => ({ name, message }));
}

/**
 * Puts each field message from a VALIDATION_FAILED problem on its React Hook Form field, so the
 * field's `FieldError` shows it. Returns the fields it set (for `ErrorSummary`); [] when the
 * error has no field messages, so the caller shows the problem another way.
 *
 * ```ts
 * onError: (error) => setSummary(applyFieldErrors(error, form.setError)),
 * ```
 */
export function applyFieldErrors<TName extends string>(
  error: unknown,
  setError: (name: TName, error: { type: string; message: string }) => void,
): FormFieldError[] {
  const errors = fieldErrors(error);
  for (const { name, message } of errors) {
    setError(name as TName, { type: "server", message });
  }
  return errors;
}

function isFieldError(value: unknown): value is ProblemFieldError {
  if (typeof value !== "object" || value === null) return false;
  const { field, message } = value as Record<string, unknown>;
  return typeof field === "string" && typeof message === "string";
}

/**
 * What to show for any error from a generated hook: the message for its problem code, the
 * offline notice when the API never answered, or the unexpected notice for anything else. A form
 * passes "form", so an unexpected failure leads with "That didn't save.".
 *
 * ```tsx
 * onError: (error) => toastNotice(problemNotice(error)),          // an action with no form
 * <ErrorSummary notice={problemNotice(error, "form")} />           // a form
 * ```
 */
export function problemNotice(error: unknown, where: "form" | "action" = "action"): ProblemNotice {
  const code = problemOf(error)?.code;
  if (code !== undefined && code !== "INTERNAL_ERROR" && Object.hasOwn(problemMessages, code)) {
    return { kind: "problem", ...problemMessages[code] };
  }
  if (code === undefined && isOffline(error)) return offlineNotice;
  return where === "form" ? unexpectedFormNotice : unexpectedNotice;
}

// fetch() rejects with a TypeError when there is no answer at all; a gateway status (502–504)
// without a problem body means the proxy answered but the API is down.
function isOffline(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return error instanceof ApiError && error.status >= 502 && error.status <= 504;
}
