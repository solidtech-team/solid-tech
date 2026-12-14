# Readable code

Write for the teammate who reads it next month without you. When in doubt, choose the plainer
version.

## Names

- Use the words of `docs/business-flow.md`: variant, stock movement, reservation, business day,
  batch, China order. One name per idea across the codebase: don't call the same thing an
  "item" in one class and a "line" in the next.
- Whole words, no abbreviations (`quantity`, not `qty`; `category`, not `cat`), except `id`.
- Methods say what they do for the business (`archive`, `listPublicTree`,
  `createFirstAdminIfNone`), booleans read as a question (`isActive`, `existsBySlug`,
  `hasAdmin`).

## Shape

- A method does one thing at one level of detail. When it needs a comment to separate its
  steps, the steps are private methods named after them.
- Check and leave early (guard clauses) instead of nesting `if` inside `if`.
- Public methods first, then private helpers in the order they're called, mappers last.
- Constants are `private static final` in UPPER_SNAKE_CASE with a name that says what the number
  means (`MAX_SLUG_ATTEMPTS`). No magic numbers.

## Java

- Plain Java: no Lombok (it isn't a dependency). Write the constructor and the getters.
- Records for data that is passed around (service views, results); enums for fixed sets.
- `final` fields injected through the constructor; never field injection.
- `var` only when the type is obvious from the right-hand side (`var answer = mvc.post()...`).
- `Optional` only as a return type for "might not exist"; never as a field or parameter.
- Streams for a simple map / filter / collect; a `for` loop when there are several steps or
  early exits. `.toList()` gives an unmodifiable list; return it as is.
- Unchecked exceptions only (`errors.md`).

## Comments

- Each class has a Javadoc saying what it is for. Each public service method that applies a
  business rule says which rule.
- Inside methods, comment **why**, not what: the business reason, the database difference, the
  library quirk (`// Spring Boot applies server.servlet.session.cookie.* only with an embedded
  server, so the cookie is set here.`).
- No commented-out code, no `TODO` without an issue number, no comment that only repeats the
  code. No author or AI tags (root `AGENTS.md`, rule 9).

## Format

`./mvnw spotless:apply` formats everything (google-java-format, AOSP style); don't fight it or
hand-align code. Imports are explicit (no `*`).
