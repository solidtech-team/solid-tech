# AGENTS.md — apps/api

Spring Boot 4.2 (Java 25) modular monolith. Root rules in `../../AGENTS.md` apply here too.

**Before writing or changing any Java here, load the `spring-api` skill**
(`../../.agents/skills/spring-api/SKILL.md`): it shows the one way we write each kind of class,
so the code reads as if one person wrote it. This file has the rules; the skill shows how.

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
  types that service returns are `public`. A module may also have a public interface for something
  it needs from a module that depends on it (`catalog/ReservedStock`, implemented in `inventory`),
  so two modules never depend on each other. Entities, repositories, controllers, mappers and
  helpers are package-private (no modifier).
- **Modules talk through services only.** `orders` calls `settings`' public service for a
  delivery method's fee; it never touches `settings`' repository, entity or table.
- Controllers live in their module, are package-private, and stay thin: validate, call the
  service, map to the generated model.
- **No cycles.** Modules never depend on each other in a cycle; `platform`'s four packages
  (`security`, `web`, `storage`, `time`) each count as a module. `ArchitectureTest` checks it.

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
- **Before changing the DBML or writing a migration, load the `database-design` skill**
  (`../../.agents/skills/database-design/SKILL.md`). For a query or an index, read
  `../../.agents/skills/supabase-postgres-best-practices/` and the project notes in
  `../../.agents/skills/README.md`.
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
  characters (Postgres limit). Every foreign key column gets an index, unless a key or
  index already starts with it.
- JPQL only; any native SQL sits behind one interface with an Oracle and a Postgres
  implementation.
- Money is `BigDecimal` in Java (never `double`), a decimal string in JSON. Only the server
  calculates totals, discounts, fees and costs.
- Cost, average cost and profit appear only in admin-role DTOs, never in employee or public ones.
- Products and variants are archived (a flag), never deleted.

## Libraries

Read the root `AGENTS.md` "Libraries" rule first. Versions come from `pom.xml`: the Spring Boot
parent manages everything without its own `<version>`; the rest are properties at the top.
`./mvnw dependency:tree` shows the exact versions, and
`./mvnw compile -Dmaven.compiler.showDeprecation=true` lists deprecated calls (keep it empty).

| Library | Major | What changed from what most examples show |
| --- | --- | --- |
| Java | 25 | Records, `switch` patterns, text blocks and `var` are all fine to use. |
| Spring Boot | 4 | One starter per feature (`spring-boot-starter-webmvc`, `-flyway`, `-session-jdbc`), each with a `-test` twin. Config keys: check the docs' "Application Properties" for 4.x. |
| Spring Framework | 7 | Jakarta packages only (`jakarta.*`, never `javax.*`). |
| Spring Security | 7 | Lambda DSL only (`http.csrf(csrf -> ...)`), `authorizeHttpRequests`, a `SecurityFilterChain` bean; no `WebSecurityConfigurerAdapter`, no `.and()`. Role checks with `@PreAuthorize` (`@EnableMethodSecurity`). |
| Spring Session JDBC | 4 | Sessions live in `spring_session`; the cookie is set in `SecurityConfig`, not `application.yml`. |
| Jackson | 3 | Packages are `tools.jackson.*` (`tools.jackson.databind.json.JsonMapper`); only the annotations stay in `com.fasterxml.jackson.annotation`. |
| Hibernate ORM | 7 | Jakarta Persistence 3.2; `ddl-auto=validate` (Flyway owns the schema). |
| Flyway | 12 | Database support is a separate module (`flyway-database-oracle`, `-postgresql`). |
| JUnit | 6 | Jupiter API as before; tests use `MockMvcTester` (AssertJ) like the existing ones, not `MockMvc` + `perform()`. |
| Testcontainers | 2 | Modules are `testcontainers-<name>` (`testcontainers-postgresql`); see `TestDatabase`. |
| ArchUnit | 1 | Use `archunit-junit6`, not `archunit-junit5`: we run JUnit 6. Rules are `@ArchTest` fields in `ArchitectureTest`. |
| springdoc-openapi, openapi-generator | `pom.xml` properties | Swagger UI shows the contract file; an API change goes in `contracts/openapi.yaml`, not in controller annotations. |

Official docs: [Spring Boot](https://docs.spring.io/spring-boot/),
[Spring Security](https://docs.spring.io/spring-security/reference/),
[Spring Session](https://docs.spring.io/spring-session/reference/),
[Hibernate](https://hibernate.org/orm/documentation/), [Flyway](https://documentation.red-gate.com/flyway),
[Testcontainers](https://java.testcontainers.org/). Pick our version in each site's version picker.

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
