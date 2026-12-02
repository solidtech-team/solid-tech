# AGENTS.md — Solid Tech

Stock + sales system for a tech accessories store: one Spring Boot API, a React admin/POS
for staff, and a TanStack Start storefront for customers. Oracle 23ai (assignment) and
PostgreSQL (the store, later) are both supported from day one.

Read before changing anything:
- How the store works: [Business Flow Guide](https://claude.ai/artifact/CoGYEzBfXxZumrPivDc89S)
- How the team works: [Team Playbook](https://claude.ai/artifact/64cdUCmHzPrUqNKZVnsCav)
- Folder-specific rules: `apps/api/AGENTS.md`, `apps/admin/AGENTS.md`, `apps/storefront/AGENTS.md`
- Database schema: `docs/database/solid-tech-store.dbml` (paste into dbdiagram.io for the ERD)
- Skills for specific work, e.g. SQL and migrations: `docs/skills/README.md`

## Folder map

| Path | What | Tooling |
| --- | --- | --- |
| `apps/api/` | Spring Boot API, one package per module | Maven wrapper (`./mvnw`), not a pnpm workspace |
| `apps/admin/` | Admin + POS SPA for staff | Vite+ / React (pnpm workspace) |
| `apps/storefront/` | Customer storefront, SSR for SEO | TanStack Start (pnpm workspace) |
| `packages/api-client/` | Generated TanStack Query client + MSW mocks + Zod schemas | Orval (pnpm workspace) |
| `contracts/openapi.yaml` | The one API contract | OpenAPI 3.1 |
| `infra/` | Docker Compose: Oracle 23ai Free + PostgreSQL | Docker |
| `docs/` | DBML schema (`database/`), skills (`skills/`), longer references | Markdown, DBML |
| `.github/` | CI workflow, issue forms, PR template, CODEOWNERS | GitHub Actions |

## Running things

Commands run from the repo root unless stated. See `README.md` for prerequisites.

```bash
cp .env.example .env                 # once; local-only values
pnpm install                         # JS workspaces; also regenerates the API client
pnpm generate:api-client             # after every change to contracts/openapi.yaml
pnpm dev:admin                       # http://localhost:5173 (needs the API running)
pnpm dev:storefront                  # http://localhost:3000
pnpm check                           # format + lint + type check, both web apps
```

Databases (`infra/`) and the API (`apps/api/`) have their own sections in `README.md`.

## Non-negotiable rules

1. **No direct pushes to `main`.** Every change is a branch + pull request. Squash merge only.
2. **Every schema change ships twice:** an Oracle migration in `db/migration/oracle/` and a
   Postgres migration in `db/migration/postgresql/`, same version number, same meaning.
3. **Money:** a decimal string in JSON (`"12.50"`), `BigDecimal` in Java, never a float.
   Only the server calculates money (totals, discounts, fees, costs); clients display it.
4. **Employees never receive cost or profit fields.** Cost, average cost, margin and profit
   exist only in admin-role responses. Never add them to an employee or public DTO.
5. **Products and variants are archived, never deleted.** Orders and stock history point at
   them forever.
6. **Contract first.** Change `contracts/openapi.yaml`, regenerate, then implement. Never
   hand-edit generated code (Java in `target/generated-sources`, TS in
   `packages/api-client/src/generated/`); it is gitignored and rebuilt.
7. **Modules talk only through each other's public service.** Never read another module's
   tables, repositories or entities.
8. **No secrets in git.** Real values live in `.env` (gitignored); `.env.example` holds
   placeholders only.

## API conventions (details in the Business Flow Guide)

- Paths: `/api/v1/public/**` (customers, no login) and `/api/v1/staff/**` (staff session).
- Plural nouns, camelCase JSON, ISO 8601 UTC timestamps, `?page=&size=&sort=` paging.
- Errors: RFC 9457 Problem Details (`application/problem+json`) with a stable `code`.
- Checkout sends an `Idempotency-Key` header.

## Frontend state and validation (both web apps)

Each kind of state has one home; don't add another state library.

| State | Home |
| --- | --- |
| Server data: products, stock, orders, reports | TanStack Query, through the generated hooks in `@solid-tech/api-client` |
| Filters, category, search, pagination | URL search params, validated with Zod in the route's `validateSearch` |
| Forms | React Hook Form + Zod (`zodResolver` from `@hookform/resolvers/zod`) |
| Open sheets, tabs, toggles | `useState` / context, inside the feature |
| Storefront cart, POS ticket being built | Zustand, one store per feature (`features/cart`, `features/pos`) |

- Zod schemas for request bodies, params and responses are generated from the contract:
  `import { ... } from "@solid-tech/api-client/zod"`. Build form schemas on them with
  `.extend()` / `.pick()` for form-only rules instead of retyping the fields.
- Never copy server data into Zustand. The cart and the POS ticket hold only variant ids and
  quantities; names, prices and stock always come from TanStack Query (prices only from the
  server).

## Branches and commits

- One issue = one branch = one PR. Branch: `<type>/<issue#>-<short-slug>`, lowercase,
  e.g. `feat/12-product-archive`, `fix/31-cart-bundle-total`, `chore/3-docker-compose`.
- Types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `spike`.
- Commits: Conventional Commits, `type(scope): summary` in the present tense, scope = module
  or app, e.g. `feat(catalog): add product archive endpoint`.
- The PR body says `Closes #<issue>` (or `Part of #<issue>` when the issue needs more).
- Keep PRs small (ideally under 400 changed lines). Sothcheat reviews and merges every PR
  from Sophorn and Koemseng.

## Definition of Done (short form)

Acceptance criteria work for real · merged through a PR with green CI · tests on both
databases · migrations for both databases · no cost/profit for employees · API changes
visible in Swagger UI · lint and format pass.
