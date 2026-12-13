# AGENTS.md — apps/api

Spring Boot 4.2 (Java 25) modular monolith. Root rules in `../../AGENTS.md` apply here too.

## Layout

```
src/main/java/com/solidtech/api/
├─ SolidTechApplication.java
├─ platform/            Sothcheat: cross-cutting code
│  ├─ security/         HTTP security rules, 401/403 as ProblemDetail, (later) login
│  ├─ web/              GlobalExceptionHandler, ApiException, PingController
│  ├─ storage/          product image files
│  └─ time/             clock, UTC, business day
├─ catalog/             Sophorn
├─ inventory/ orders/ payments/ returns/                 Sothcheat
└─ receiving/ reports/ staff/ settings/ customers/       Koemseng
src/main/resources/
├─ application.yml (+ -oracle, -postgres, -demo)
└─ db/migration/oracle/  db/migration/postgresql/
```

Each module's `package-info.java` says what it owns. There is no delivery module: delivery
methods belong to `settings`, order delivery belongs to `orders`.

## Module rules

- **Flat packages.** A module is one package. Only its service (e.g. `CatalogService`) and the
  types that service returns are `public`. Entities, repositories, controllers, mappers and
  helpers are package-private (no modifier).
- **Modules talk through services only.** `orders` calls `settings`' public service for a
  delivery method's fee; it never touches `settings`' repository, entity or table.
- Controllers live in their module, are package-private, and stay thin: validate, call the
  service, map to the generated model.

## Contract first

- The API is defined in `../../contracts/openapi.yaml`. `./mvnw compile` generates Java
  interfaces and models into `target/generated-sources/openapi`
  (`com.solidtech.api.generated.api` / `.model`). Never edit or commit them.
- A controller `implements` the generated interface (one per OpenAPI tag, e.g. `PlatformApi`).
  Endpoints in the contract that nobody has implemented yet answer 501.
- Swagger UI (`/swagger-ui/index.html`) shows the contract file itself.
- Generated `model.ProblemDetail` is only the contract's schema: in Java, return Spring's
  `org.springframework.http.ProblemDetail` (see below).

## Errors

- Every error is RFC 9457 Problem Details (`application/problem+json`) with a stable `code`.
- From a module, throw `ApiException(HttpStatus, "CODE", "human detail")`, e.g.
  `new ApiException(HttpStatus.CONFLICT, "INSUFFICIENT_STOCK", "Only 2 left")`. Codes are
  UPPER_SNAKE_CASE and never change once clients use them.
- A new code gets its on-screen message in `../../packages/api-client/src/problem-messages.ts`
  (and a test line) in the same PR. Screens never show `detail`: it is for logs and for people
  testing the API by hand.
- Validation failures answer 400 `VALIDATION_FAILED` with `errors: [{ field, message }]`; the
  messages come from `src/main/resources/ValidationMessages.properties` ("Enter a {field}."),
  so don't write a `message` on a constraint unless that field needs its own wording.
- `GlobalExceptionHandler` adds `code` to Spring's own errors (400, 404, 405, ...); security
  writes 401 `UNAUTHENTICATED` and 403 `FORBIDDEN`. Don't catch and swallow exceptions.

## Data and money

- Schema changes go through Flyway only (`ddl-auto=validate`). Every change ships twice, same
  file name: `db/migration/oracle/V202612101430__add_x.sql` and
  `db/migration/postgresql/V202612101430__add_x.sql` (the version is the time you write it,
  `yyyyMMddHHmm`), with the same table, column, constraint and index names. The DBML
  (`../../docs/database/solid-tech-store.dbml`) is the target: migrate a table to its shape,
  including its CHECK constraints by the names written there. A change the DBML doesn't have
  needs Sothcheat's OK and a DBML update in the same PR. Never edit a migration that has been
  merged; add a new one.
- Before writing SQL, read `../../.agents/skills/supabase-postgres-best-practices/` and the project
  notes in `../../.agents/skills/README.md`.
- Types (V1 set these; keep them):

  | Kind | PostgreSQL | Oracle | Java |
  | --- | --- | --- | --- |
  | id / FK | `bigint generated always as identity` / `bigint` | `number(19) ...` / `number(19)` | `Long` |
  | count, position | `integer` | `number(10)` | `Integer` |
  | short string | `varchar(n)` | `varchar2(n char)` | `String` |
  | long text | `text` | `clob` | `String` + `@JdbcTypeCode(SqlTypes.LONG32VARCHAR)` |
  | enum | `varchar(30)` + `check (x in (...))` | same | Java enum + `@Enumerated(STRING)` |
  | money | `numeric(10,2)` | `number(10,2)` | `BigDecimal` |
  | flag | `boolean` | `boolean` | `boolean` |
  | timestamp | `timestamptz` | `timestamp with time zone` | `Instant` |
  | date | `date` | `date` | `LocalDate` |
  | JSON | `jsonb` | `json` | `@JdbcTypeCode(SqlTypes.JSON)` |

- Names: lowercase snake_case; constraints `<table>_pkey`, `<table>_<col>_key` (unique),
  `<table>_<col>_fkey`, `<table>_<col>_check` (a CHECK over several columns: `<table>_<topic>_check`,
  e.g. `orders_money_check`); indexes `<table>_<cols>_idx`, at most 63
  characters (Postgres limit). Every foreign key column gets an index.
- JPQL only; any native SQL sits behind one interface with an Oracle and a Postgres
  implementation.
- Money is `BigDecimal` in Java (never `double`), a decimal string in JSON. Only the server
  calculates totals, discounts, fees and costs.
- Cost, average cost and profit appear only in admin-role DTOs, never in employee or public ones.
- Products and variants are archived (a flag), never deleted.

## Profiles and config

- `oracle` or `postgres` picks the database (connection values from the root `.env`).
  `demo` is layered on top for the final presentation (`oracle,demo`); it's a placeholder for now.
- Secrets only from environment variables / `.env`, never in YAML. Add new variables to
  `../../.env.example` with a comment.

## Tests

- `./mvnw verify` runs all tests plus the Spotless format check, on PostgreSQL.
  `./mvnw verify -Dtest.db=oracle` runs the same tests on Oracle. Docker must be running:
  Testcontainers starts the database (same images as `infra/docker-compose.yml`).
- Every integration test does `@Import(TestDatabase.class)` and never names a database: the
  same test runs on both. CI (`.github/workflows/ci.yml`) runs the suite once per database,
  so an Oracle-only failure shows up on the PR as a red "API (oracle)" check.
- Need a database-specific test? Check `test.db` with `@EnabledIfSystemProperty`, and only
  when the behaviour really differs.
- `./mvnw spotless:apply` formats the code (google-java-format, AOSP style).
