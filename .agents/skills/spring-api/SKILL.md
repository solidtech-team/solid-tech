---
name: spring-api
description: How Solid Tech's Spring Boot API is written, so code from every person and every agent reads as if one careful author wrote it. Load it BEFORE writing or changing any Java under apps/api (a module, service, entity, repository, controller, security rule, validation, error, test or config), and when reviewing API code. Covers the shape of each class, transactions, errors, security and data safety, readable code, and tests on both databases. Not for the DBML or migrations (use database-design), for tuning SQL (use supabase-postgres-best-practices with the notes in .agents/skills/README.md) or for the web apps.
---

# Writing the Solid Tech API

The rules are in `AGENTS.md` (root) and `apps/api/AGENTS.md`, and the business rules in
`docs/business-flow.md`; they win over this skill. This skill is the **how**: one way to write
each kind of class, so a reviewer can't tell who wrote it.

## Before you write

1. Read the story's acceptance criteria and the `docs/business-flow.md` section for the module.
2. Check the library version and its docs (root `AGENTS.md`, "Libraries"; the table in
   `apps/api/AGENTS.md`). Write for Spring Boot 4, Spring Security 7, Jackson 3, Hibernate 7.
3. Change `contracts/openapi.yaml` first, then `./mvnw compile` to regenerate the interfaces.
4. Read the module's `package-info.java` and the closest existing class of the same kind, and
   match it. The best examples today:

   | Kind | Example |
   | --- | --- |
   | Public service, returned records | `catalog/CategoryService.java`, `staff/StaffService.java` |
   | Entity | `catalog/Category.java`, `staff/Staff.java` |
   | Repository, JPQL projection | `catalog/CategoryRepository.java` |
   | Controller | `catalog/CategoryController.java` |
   | Startup task | `staff/FirstAdminSetup.java` |
   | API test (real HTTP through MockMvc) | `catalog/CategoryApiTest.java`, `platform/security/StaffSessionApiTest.java` |

## Build a slice in this order

contract → migration (both databases) → entity → repository → service → controller → tests.
Load the `database-design` skill for the migration. The other steps are described in the reference
files; read the one you are about to write.

| Writing | Read |
| --- | --- |
| Entity, repository, service, controller, module layout | [references/module.md](references/module.md) |
| Errors, validation, error codes | [references/errors.md](references/errors.md) |
| Access, sessions, secrets, logging, untrusted input | [references/security.md](references/security.md) |
| Money, time, stock, transactions, queries | [references/data.md](references/data.md) |
| Tests | [references/tests.md](references/tests.md) |
| Naming, comments, method size, Java features | [references/style.md](references/style.md) |

## The short version

- **One module, one flat package.** Only the service and the records it returns are `public`.
  Other modules call that service, never its repository, entity or table.
- **Controllers are thin.** They implement the generated interface, check the role with
  `@PreAuthorize`, call one service method and map its record to the generated model. No
  business rule, no repository, no transaction in a controller.
- **Services hold the rules.** They take plain values (never generated web models), return
  records, and own the transaction (`@Transactional`, `readOnly = true` for reads).
- **Errors are `ApiException(status, "CODE", detail)`.** A new code gets its message in
  `packages/api-client/src/problem-messages.ts` in the same PR. Never catch and swallow.
- **Check the role in the API**, on every admin-only operation. Employee and public responses
  never carry cost or profit fields.
- **Money is `BigDecimal`**, stock changes only through a stock movement, time is `Instant`.
- **Every behaviour in the acceptance criteria has a test** that goes through HTTP and runs on
  both databases.
- **Readable first:** names from the business guide, small methods, comments that say why.

## Before you call it done

- [ ] `./mvnw spotless:apply` then `./mvnw verify` (PostgreSQL) pass.
- [ ] `./mvnw verify -Dtest.db=oracle` passes, or CI's "API (oracle)" check is green.
- [ ] `./mvnw compile -Dmaven.compiler.showDeprecation=true` shows no deprecation warning from
      your code.
- [ ] Each acceptance criterion has a test that fails without your change.
- [ ] No new `public` class besides the service and its records; no import of another module's
      internals.
- [ ] Every admin-only endpoint has `@PreAuthorize("hasRole('ADMIN')")` and a test that an
      employee gets 403.
- [ ] No cost or profit field reachable from an employee or public response.
- [ ] New error codes are in the contract's responses and in `problem-messages.ts`.
- [ ] No secret, password or personal data in code, logs, tests' committed values or comments
      (test passwords are made-up strings used only inside the test).

When the existing code does something differently from this skill, follow the skill in the code
your story writes, and leave the old code alone unless your story changes it (write it in the PR
description instead).
