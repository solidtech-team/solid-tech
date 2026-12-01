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
  `new ApiException(HttpStatus.CONFLICT, "OUT_OF_STOCK", "Only 2 left")`. Codes are
  UPPER_SNAKE_CASE and never change once clients use them.
- `GlobalExceptionHandler` adds `code` to Spring's own errors (400, 404, 405, ...); security
  writes 401 `UNAUTHENTICATED` and 403 `FORBIDDEN`. Don't catch and swallow exceptions.

## Data and money

- Schema changes go through Flyway only (`ddl-auto=validate`). Every change ships twice, same
  version: `db/migration/oracle/V7__add_x.sql` and `db/migration/postgresql/V7__add_x.sql`.
  Never edit a migration that has been merged; add a new one.
- Portable types: enums as VARCHAR + CHECK, booleans as the DB's boolean, JSON as JSON/jsonb,
  timestamps in UTC (`Instant` / `OffsetDateTime`). JPQL only; any native SQL sits behind
  one interface with an Oracle and a Postgres implementation.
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

- `./mvnw verify` runs all tests plus the Spotless format check. Docker must be running:
  Testcontainers starts Oracle and Postgres (same images as `infra/docker-compose.yml`).
- Anything that touches the database is tested on both: import `OracleTestcontainers` and
  `PostgresTestcontainers` (see `OracleContextLoadTest` / `PostgresContextLoadTest`).
- `./mvnw spotless:apply` formats the code (google-java-format, AOSP style).
