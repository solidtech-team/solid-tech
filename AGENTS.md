# AGENTS.md — Solid Tech

Stock + sales system for a tech accessories store: one Spring Boot API, a React admin/POS
for staff, and a TanStack Start storefront for customers. Oracle 23ai (assignment) and
PostgreSQL (the store, later) are both supported from day one.

Read before changing anything:
- How the store works: `docs/business-flow.md`. Every business rule is decided there; it is
  the source of truth and wins over code, issues and the DBML.
- Folder-specific rules: `apps/api/AGENTS.md`, `apps/admin/AGENTS.md`, `apps/storefront/AGENTS.md`
  (read the one for the app you are changing).
- Database schema: `docs/database/solid-tech-store.dbml` (paste into dbdiagram.io for the ERD).
  It is the target schema and already follows the business rules; the database is behind it.
  "Schema changes not yet in the database" in `docs/business-flow.md` lists each difference
  and the story that migrates it.
- UI work: `DESIGN.md` (tokens, components and rules for every screen) and the artboard for
  your screen on the [Design canvas](https://claude.ai/code/artifact/bb41dc4c-70cd-4f0d-9a54-917e88ee938c). Every colour, size and space comes from a
  token; for sizes, page widths and column order, `DESIGN.md` and the redesign handoffs
  (`docs/design/admin-redesign.md`, `docs/design/storefront-pos-redesign.md`) win over the artboard;
  ask about any other disagreement. Shared components and the theme are
  in `packages/ui` (read its `AGENTS.md`).
- Skills for specific work (API code, SQL and migrations, UI): `.agents/skills/README.md` says
  which skill to load for which job. Any change to Java in `apps/api` starts by loading
  `spring-api`. Most agents find them there on their own; Claude Code needs the local
  link in README's "AI coding agents".

## Starting a task

You work on one GitHub issue at a time. Its acceptance criteria are the spec. Every issue goes
through three steps, in order, and each one waits for the person you work with: **restate,
plan, build**. Don't skip ahead, even when the issue looks small.

### 1. Restate (no code, no plan yet)

1. Run both `gh issue view <n>` (the story) and `gh issue view <n> --comments` (only the comments).
   Read the story, its acceptance criteria, and the **Builds** and **Owner** lines. A to-do that
   the team left in a comment is part of the work: list its points in your restatement. Builds
   says which parts the story makes: the API, the admin app, the storefront, or a mix. If it is
   blocked by an open issue (`gh issue view <n> --json blockedBy` or the issue page), stop and say
   so.
2. Read the sections of `docs/business-flow.md` for the module, the `AGENTS.md` of every app
   in Builds, and for UI work `DESIGN.md` and the screen's artboard.
3. Reply with, in your own words and briefly:
   - **Goal:** what the story is for, and which app(s) and screen(s) it builds (from Builds
     and the artboard), in one or two sentences.
   - **Criteria:** each acceptance criterion and how you will meet it.
   - **Rules used:** the `docs/business-flow.md` sections you relied on, by name.
   - **Out of scope:** what you will not build.
   - **Questions:** anything unclear or that you had to assume.
4. Stop and wait. The person confirms or corrects; restate again after a big correction. When
   the issue leaves decisions open, use the `grilling` skill to settle them in rounds before
   you plan.

### 2. Plan (no file edits)

Once the restatement is confirmed, plan without changing files. Use your tool's plan mode if it
has one (Claude Code: Shift+Tab; opencode: Tab to the plan agent; Antigravity: Planning mode).

Plan in **vertical slices, never horizontal layers.** A slice is one acceptance criterion (or a
part of one) built through every layer it needs, in this order:

1. its piece of `contracts/openapi.yaml`, then `pnpm generate:api-client`;
2. migrations for both databases, if the schema changes (see Non-negotiable rules);
3. the API: entity, repository, service, controller, with tests on both databases;
4. the screen that uses it, through the generated hooks.

Each slice ends working and checkable on its own. "All the endpoints first, then all the
screens" is the horizontal plan we don't use. For each slice, list the files it touches and how
you will check it. Then stop and wait for the plan to be approved.

### 3. Build

1. Branch from an up-to-date `main`: `<type>/<n>-<slug>` (see Branches and commits).
2. Build the slices in the approved order. Before using a library, check its version and docs
   (Libraries, below). After each slice, run the checks in Running things. When a check
   fails, stop building and use the `debugging-and-error-recovery` skill to find the cause.
3. If the plan turns out wrong (a rule you missed, a slice that doesn't fit), stop and say so
   before changing course.
4. Before you call the work done, use the `verification-before-completion` skill: run the
   checks and show their output. Then review your own branch with the `review-pr` skill
   (`.agents/skills/review-pr/`) and fix every "Must fix" it finds.
5. Open a PR with `Closes #<n>` (or `Part of #<n>` for a slice of a large story). Put the
   approved plan in its Plan section as a checklist, and list anything you were unsure about.

Stop and ask the issue's owner or Sothcheat (don't guess) when:
- the issue, `docs/business-flow.md`, the DBML or existing code disagree;
- a case isn't covered by the guide or the acceptance criteria;
- the work needs a new dependency, a new table or column the issue doesn't list, or a change
  outside the issue's module.

## How we write code

Work like a lazy senior developer: the best code is the code you didn't have to write. Before
you write anything new, take the first step that fully works:

1. **Does it need to exist?** If no acceptance criterion needs it, don't build it. Name it in
   the PR instead.
2. **Is it already in this repo?** A component in `packages/ui`, a generated hook or Zod schema
   from `@solid-tech/api-client`, `applyFieldErrors` and `problemNotice`, another module's
   public service, or the way a merged story already solved the same problem. Use it the way
   the code around it does.
3. **Does the platform already do it?** Spring, the JDK, the browser, or the API of a library
   the code already uses.
4. **Is it in a dependency we already have?** Check `package.json` or `apps/api/pom.xml`. A
   new library needs Sothcheat's OK first.
5. **Only then write new code:** the least code that meets the criteria.

- **Keep it simple.** No options, settings, abstractions or "for later" code nobody asked for.
  A helper with one caller stays where it is used. If the code could be much shorter, rewrite
  it.
- **Keep changes surgical.** Every changed line traces back to the issue. Don't reformat,
  rename or refactor the code around yours, and match its style. Remove the imports and code
  your own change left unused; mention other dead code in the PR instead of deleting it.
- **Lazy never means unfinished.** The change still reaches every caller, test and fixture it
  affects, and meets the Definition of Done: tests on both databases, migrations for both when
  the schema changes, and validation and error handling where data comes in.

## Project board

The board is GitHub Project #1 (`solidtech-team`): every issue with its Status, Sprint,
Priority, Module and Story points. Reading it needs the `project` scope once per machine:
`gh auth refresh -s project` (read-only commands below; don't change other people's items).

```bash
# Your items in the current sprint (replace the login)
gh project item-list 1 --owner solidtech-team --limit 300 --format json \
  --jq '.items[] | select(.sprint.title=="Sprint 1" and ((.assignees//[]) | index("PhenSoPhorn"))) | "#\(.content.number) [\(.status)] \(.title)"'

# What blocks an issue, and its fields on the board
gh issue view <n> --json blockedBy --jq '.blockedBy.nodes[] | "#\(.number) \(.state) \(.title)"'
gh project item-list 1 --owner solidtech-team --limit 300 --format json \
  --jq '.items[] | select(.content.number==<n>) | {status, sprint: .sprint.title, priority, module}'
```

Status flow: Backlog → Ready → In progress (when you branch) → In review (PR open) → Done
(merged). Move your own item on the board page; an agent only reads it.

## Scope

The MVP is the **Must** stories on the project board; Should and Could come after. Stay inside
your issue: no extra features, no refactoring of code the issue doesn't touch, no "while I'm here"
fixes (write them in the PR description instead).

The store decided against these. Don't build them, even as an option:
- SKU or barcode fields, scanning, or label printing (staff search by product and variant name);
- an online payment gateway or card payments (payment happens in Telegram: cash or ABA KHQR);
- customer accounts or customer login (customers are identified by phone number);
- JWT or token auth for staff (server session with a secure cookie);
- a Khmer-language UI (English only for now; prices may show riel);
- dark mode on the storefront or the POS (the admin has light and dark);
- deleting products, variants, staff or stock movements (archive, deactivate, or add a correcting row);
- anything under "Not in v1" in `docs/business-flow.md`.

## Store rules you will hit most

Short versions; the sections of `docs/business-flow.md` have the details and examples.
- Everything sold is a **variant**; price and stock live on the variant.
- Stock changes only through a `stock_movements` row with a reason, in the same transaction as
  `stock_on_hand`. Never set stock directly; never go below zero.
- Sell **available** stock (on hand − active reservations). Website orders reserve for 30 min.
- An order takes stock at `confirmed` and counts as a sale only at `completed` (there is no
  `packed` step: staff tap Complete at hand-off or pickup). Reports group by
  `business_date` (delivery orders after 19:30 count for the next day).
- Payment methods: `cash`, `aba`, `exchange_credit`. Amounts in USD or KHR; KHR is suggested
  rounded up to the nearest 100 riel.
- Delivery fee = the highest of the method's fee and any item's flat fee, never the sum.
- An order discount ($ or %) is decided by an admin in the Telegram chat; the order records that
  admin and a reason. There is no approve/reject step in the system.
- Customer phone numbers are stored in international form (`0978704822` → `+855978704822`).
- Order codes look like `ST-YYMMDD-NNNN`.

## Folder map

| Path | What | Tooling |
| --- | --- | --- |
| `apps/api/` | Spring Boot API, one package per module | Maven wrapper (`./mvnw`), not a pnpm workspace |
| `apps/admin/` | Admin + POS SPA for staff | Vite+ / React (pnpm workspace) |
| `apps/storefront/` | Customer storefront, SSR for SEO | TanStack Start (pnpm workspace) |
| `packages/ui/` | Shared theme + shadcn components for both apps (`@solid-tech/ui`) | Tailwind v4, shadcn base-nova |
| `packages/api-client/` | Generated TanStack Query client + MSW mocks + Zod schemas | Orval (pnpm workspace) |
| `contracts/openapi.yaml` | The one API contract | OpenAPI 3.1 |
| `infra/` | Docker Compose: Oracle 23ai Free + PostgreSQL | Docker |
| `DESIGN.md` | Design system: tokens (generated from `docs/design/tokens.json`) and UI rules | DESIGN.md format |
| `docs/` | Business rules (`business-flow.md`), DBML schema (`database/`), design source (`design/`) | Markdown, DBML |
| `.agents/skills/` | Agent Skills for specific work, with a "which skill, when" table | Markdown |
| `.github/` | CI workflow, issue forms, PR template, CODEOWNERS | GitHub Actions |

## Running things

Commands run from the repo root unless stated. See `README.md` for prerequisites.

```bash
cp .env.example .env                 # once; local-only values
pnpm install                         # JS workspaces; also regenerates the API client
pnpm generate:api-client             # after every change to contracts/openapi.yaml
pnpm dev:admin                       # http://localhost:5173 (needs the API running)
pnpm dev:storefront                  # http://localhost:3000
pnpm check                           # format + lint + type check: ui, admin, storefront
pnpm design:tokens                   # after copying a new docs/design/tokens.json
pnpm lint:design                     # DESIGN.md and the theme are current; DESIGN.md linter
pnpm lint:tokens                     # UI code uses design tokens only (no p-[13px], no #hex)
pnpm design:check                    # admin screens in Chrome: column gaps, order, no cut-off tables
```

Databases (`infra/`) and the API (`apps/api/`) have their own sections in `README.md`.

## Non-negotiable rules

1. **No direct pushes to `main`.** Every change is a branch + pull request. Squash merge only.
2. **Every schema change ships twice:** an Oracle migration in `db/migration/oracle/` and a
   Postgres migration in `db/migration/postgresql/`, with the same file name and meaning. The
   version is the time you write it, `V<yyyyMMddHHmm>__<what>.sql` (for example
   `V202612101430__staff_must_change_password.sql`), so parallel branches never clash. The
   story that first uses a table migrates it to the DBML's shape (the DBML is the target).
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
9. **No AI attribution.** This is a graded assignment: commits, PRs, issues and code comments
   never carry `Co-Authored-By` lines for an AI tool, "Generated with ..." footers, or similar
   tags. Turn the setting off in your tool if it adds them.

## Libraries: our version, its docs, nothing deprecated

Most library mistakes are code written for another version: an old tutorial, or what the agent
remembers. Before you write code that uses a library (a new call, hook, option, annotation or
config key):

1. **Check which version we use.** JavaScript: the app's or package's `package.json` (exact
   versions; `pnpm why <name>` shows what is installed). Java: `apps/api/pom.xml`, where the
   Spring Boot parent sets most versions (`./mvnw dependency:tree` lists them all). Each app's
   `AGENTS.md` has a "Libraries" table with the main ones and what their current major version
   changed.
2. **Read the docs for that version first**, not memory or a blog post:
   - the skill for that library, if there is one (`.agents/skills/README.md`; TanStack's skills
     ship inside its packages and match the installed version);
   - the library's official docs, switched to our version in the site's version picker;
   - the library's own types and doc comments (`node_modules/<name>`, Javadoc in the IDE).
3. **Never write deprecated code.** When the docs, a `@deprecated` tag, a strikethrough in the
   editor or a compiler warning marks something deprecated, use the replacement it names. Follow
   the way the current docs recommend, even when an older way still works.
4. **Deprecated code you find:** in code your story changes, replace it in the same PR;
   anywhere else, write it in the PR description (no "while I'm here" fixes).
5. **New libraries and upgrades** need Sothcheat's OK first. Pin a stable release at least two
   weeks old; an upgrade is its own PR.

## API conventions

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
- Show every API error by its `code`, never by the problem's `detail`:
  - **A form:** the mutation's `onError` calls `applyFieldErrors(error, form.setError)` from
    `@solid-tech/api-client`. If it set fields (400 `VALIDATION_FAILED`), each field's
    `FieldError` shows its message and `<ErrorSummary items={...} />` at the top of the form links
    to each one. Otherwise show `<ErrorSummary notice={problemNotice(error, "form")} />` there
    (a "Try again" button goes in as its child).
  - **An action with no form** (a row button, a menu item): `toastNotice(problemNotice(error))`,
    with `toastNotice` from `@solid-tech/ui/components/sonner`. Every toast uses that Sonner
    toaster.
  - Both pick the look from the notice: danger, or a warning with a Wi-Fi icon when the API
    couldn't be reached.
  - Field messages come from the API's `ValidationMessages.properties`; every other message
    comes from the code table in `packages/api-client/src/problem-messages.ts`. A story that adds
    an error code adds its message there in the same PR.
- Never copy server data into Zustand. The cart and the POS ticket hold only variant ids and
  quantities; names, prices and stock always come from TanStack Query (prices only from the
  server).

## Branches and commits

- One owner per story builds every layer of it (API, migrations, screen, tests).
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
