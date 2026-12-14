# Errors and validation

Every error leaves the API as RFC 9457 Problem Details with a stable `code`.
`platform/web/GlobalExceptionHandler` and `platform/security/ProblemDetailSecurityHandler`
write them; a module only throws.

## Throwing

```java
throw new ApiException(HttpStatus.CONFLICT, "CATEGORY_IN_USE",
        "Category " + id + " still has active products");
```

| Situation | Status | Code |
| --- | --- | --- |
| A field is missing or malformed | 400 | `VALIDATION_FAILED` (automatic, see below) |
| No session | 401 | `UNAUTHENTICATED` (security does it) |
| Wrong username or password | 401 | `INVALID_CREDENTIALS` (sign-in only) |
| Signed in but not allowed | 403 | `FORBIDDEN` (`@PreAuthorize` does it) |
| The thing in the URL doesn't exist | 404 | `NOT_FOUND` |
| An id in the body points at nothing | 404 | `<THING>_NOT_FOUND`, e.g. `CATEGORY_PARENT_NOT_FOUND` |
| A business rule says no | 409 | `<THING>_<WHY>`, e.g. `CATEGORY_IN_USE`, `INSUFFICIENT_STOCK` |

- Codes are UPPER_SNAKE_CASE, say what went wrong, and never change once a client uses them.
- The `detail` is one English sentence for a developer reading logs or Swagger. It may name ids;
  it never holds a password, token, cost, or a customer's personal data. Screens never show it.
- A new code, in the same PR:
  1. listed in the operation's responses in `contracts/openapi.yaml`;
  2. given a title and description in `packages/api-client/src/problem-messages.ts`, with a test
     line in `problem.test.ts`;
  3. covered by an API test that asserts `$.code`.

## Validation

- Field rules (required, length, format, min, max) live in the **contract**. openapi-generator
  turns them into Bean Validation annotations on the generated models, and the handler answers
  400 `VALIDATION_FAILED` with one `errors` entry per field.
- Messages come from `src/main/resources/ValidationMessages.properties` ("Enter a {field}.").
  Don't write a `message` on a constraint unless that field needs its own wording.
- Rules that need the database or several fields (unique name, a parent that must be a main
  category) are checked in the service and throw an `ApiException` with a 409 code. Don't
  duplicate a contract rule in the service.

## Catching

- Don't catch `Exception`, and never catch and ignore. An unexpected error becomes a logged 500
  with a generic message; that is the right answer for a bug.
- Catch a specific exception only to turn a known case into the right answer, e.g. a
  `DataIntegrityViolationException` from a unique constraint you can name. Re-throw anything else
  unchanged (see `CategoryService.create`).
- `IllegalArgumentException` / `IllegalStateException` are for programmer mistakes and startup
  configuration (`StaffService.createFirstAdminIfNone`), not for answers to a client.
- Return `Optional` from a finder that may find nothing; never return `null` from a public
  method, and return an empty list instead of `null` for "none".
