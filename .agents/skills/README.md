# Skills

Task-specific guides for contributors and AI coding agents. Each folder is an
[Agent Skill](https://agentskills.io): a `SKILL.md` plus reference files. opencode, Gemini CLI,
Antigravity and Codex load a skill on their own when its description matches the task; you can
also name it ("use the shadcn skill"). Claude Code needs the local link in README's "AI coding
agents".

**Our own rules win.** `DESIGN.md`, `docs/business-flow.md` and the `AGENTS.md` files beat any
skill. Where a skill suggests a different colour, font, radius, spacing or motion, follow
`DESIGN.md`. The skills are about craft, and the brand is already decided.

## Which skill, when

| Skill | Use it when | Source |
| --- | --- | --- |
| [`grilling`](grilling/SKILL.md) | Restate: the issue leaves a decision open. Asks the open questions in rounds, each with a recommended answer | [mattpocock/skills](https://github.com/mattpocock/skills/tree/72188b2/skills/productivity/grilling) `72188b2`, MIT |
| [`debugging-and-error-recovery`](debugging-and-error-recovery/SKILL.md) | A test, build or check fails, or something behaves wrong: reproduce it, find the root cause, add a test that guards it | [addyosmani/agent-skills](https://github.com/addyosmani/agent-skills/tree/ad500eb/skills/debugging-and-error-recovery) `ad500eb`, MIT |
| [`verification-before-completion`](verification-before-completion/SKILL.md) | Before you say a slice is done, commit or open a PR: run the checks and show their output | [obra/superpowers](https://github.com/obra/superpowers/tree/3be5aad/skills/verification-before-completion) `3be5aad`, MIT |
| [`review-pr`](review-pr/SKILL.md) | Reviewing a PR or your own branch before opening one: plan and criteria, our rules, bugs, checks | Ours |
| [`spring-api`](spring-api/SKILL.md) | Every change to Java in `apps/api`: modules, services, entities, controllers, security, errors, tests. Load it each time, before the first line | Ours |
| [`database-design`](database-design/SKILL.md) | Every change to the DBML or a migration: designing a table, both migrations, rows that already exist. Load it each time, before the first line | Ours |
| [`supabase-postgres-best-practices`](supabase-postgres-best-practices/SKILL.md) | Writing or tuning a query or an index; the Postgres reference behind `database-design` | [supabase/agent-skills](https://github.com/supabase/agent-skills) v0.1.9, MIT |
| [`shadcn`](shadcn/SKILL.md) | Adding, composing or theming a shadcn component in `packages/ui` or an app | [shadcn-ui/ui](https://github.com/shadcn-ui/ui/tree/4233ed1/skills/shadcn) `4233ed1`, MIT |
| [`emil-design-eng`](emil-design-eng/SKILL.md) | Building a component's interactions: press and hover states, popover origin, tooltip timing | [emilkowalski/skills](https://github.com/emilkowalski/skills/tree/0f2e23b) `0f2e23b`, MIT |
| [`animate`](animate/SKILL.md) | Adding one of the motions `DESIGN.md` allows (sheets, menus, press) | same, MIT |
| [`review-animations`](review-animations/SKILL.md) | Reviewing motion code before a PR (run it by name; it doesn't load on its own) | same, MIT |
| [`make-interfaces-feel-better`](make-interfaces-feel-better/SKILL.md) | The details pass on a finished screen: optical alignment, tabular numbers, hit areas, icon weights | [jakubkrehel/make-interfaces-feel-better](https://github.com/jakubkrehel/make-interfaces-feel-better/tree/27355fc) `27355fc`, MIT |
| [`unslop-ui`](unslop-ui/SKILL.md) | The last pass on a screen's copy and decoration: eyebrow labels, "01 02 03", fake badges, text that narrates the UI | [felipebasurto/unslop-ui](https://github.com/felipebasurto/unslop-ui/tree/78cf65d) `78cf65d` (1.0.2), MIT |

Every task: `grilling` at Restate when a decision is open, `debugging-and-error-recovery`
whenever a check fails, and `verification-before-completion` before `review-pr`.

Order for an API task: `spring-api` first, then `database-design` when the schema changes, and
`supabase-postgres-best-practices` when there is a query to write. Then `review-pr` on the branch.

Order for a UI task: build from the artboard and `DESIGN.md` with `shadcn` (and
`emil-design-eng` / `animate` for interactions). Then do the details pass with
`make-interfaces-feel-better`, then `unslop-ui`, then `review-animations` if the screen moves.

### How we apply the workflow skills here

- **grilling:** only for decisions that the issue, `docs/business-flow.md` and the DBML leave
  open. Look facts up yourself (the skill says to use a sub-agent; if your tool has none, look
  them up directly) and ask the person only for decisions.
- **debugging-and-error-recovery:** its commands are npm examples; use ours instead:
  `./mvnw verify` and `./mvnw verify -Dtest.db=oracle` in `apps/api`, `pnpm check`, and
  `pnpm test`. Skip its "Safe fallback patterns" section: we don't hide a missing setting or a
  failed call behind a default value. Fail loudly and show the error by its `code`. Ignore its
  mention of a test-driven-development skill; we don't have one.
- **verification-before-completion:** "the checks" are the ones in Running things in
  `AGENTS.md`, and for API work the tests on both databases. Put the result in the PR's
  "How to test" section.

The "How we write code" section in `AGENTS.md` (reuse first, keep it simple, keep changes
surgical) is in our own words, adapted from
[ponytail](https://github.com/DietrichGebert/ponytail) and
[andrej-karpathy-skills](https://github.com/multica-ai/andrej-karpathy-skills). It lives in
`AGENTS.md` instead of a skill because it applies to every coding task, and every tool reads
`AGENTS.md` at the start.

### How we apply the UI skills here

- **shadcn:** the project uses the `base-nova` style (Base UI). Run the CLI version pinned in the
  app's `package.json` (`pnpm exec shadcn ...` from the app folder), not `shadcn@latest`.
- **unslop-ui:** use the default mode only, never `--surface`. Our tokens already set spacing,
  weights and motion, and the surface rules would fight them (the 800-weight headlines, for
  example). Keep these, whatever the skill reports:
  - the status dot on badges (it is bound to real state);
  - the row of stat cards on the admin overview (U23 is report-only);
  - the meta line on product cards.
- **make-interfaces-feel-better / emil-design-eng:** when they give a number (a duration, a
  scale, a shadow), use the token or the value in `DESIGN.md` instead.

## Not in this folder

These are useful, but their licence doesn't let us copy them, they install as plugins, or they
run programs. Install them yourself if your tool supports it:

| Skill | What for | Install |
| --- | --- | --- |
| web-design-guidelines | Reviewing a screen against Vercel's Web Interface Guidelines (a11y, forms, focus) | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) (no licence, so not copied here) |
| modern-web-guidance | Current HTML/CSS/JS patterns (dialogs, forms, CWV) | Google Chrome's [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance) plugin |
| dataviz | Charts on the admin Reports pages | Claude's built-in dataviz skill (Claude Code users) |
| Impeccable | Design critique and audit (lead only: critique, audit, polish) | [pbakaus/impeccable](https://github.com/pbakaus/impeccable), Apache-2.0, installs a CLI |

Left out on purpose:

- `frontend-design` and other "pick a visual direction" skills (UI UX Pro Max, taste). They make
  the agent choose its own palette and fonts, and ours are locked.
- The full [Superpowers](https://github.com/obra/superpowers) plugin and Addy Osmani's
  `/spec /plan /build` commands. Each brings its own whole workflow (Superpowers adds a hook
  that forces its skills before every reply and saves plans to its own folder), which would
  fight the restate, plan, build steps in `AGENTS.md`. We take single skills from them instead.
- [ECC](https://github.com/affaan-m/ECC). Over 300 skills plus hooks and an installer. Its
  stack skills conflict with our decisions: `springboot-security` uses JWT tokens,
  `springboot-patterns` writes DTOs by hand (ours are generated from the contract) and
  `react-patterns` is built around Next.js Server Components.
- The ponytail plugin (hooks on every prompt and a status line). Its reuse-first rules are in
  `AGENTS.md` instead.
- [codegraph](https://github.com/colbymchenry/codegraph). Not a skill but a program and MCP
  server that indexes the code. The repo is still small enough to search directly.

## How we apply the Postgres skill here

The skill is written for PostgreSQL. Every schema change in this repo ships for Oracle 23ai too
(`apps/api/AGENTS.md`), so apply it with these project rules:

- **Follow it for:** `bigint generated always as identity` keys, `timestamptz`, `numeric` money,
  enums as strings with a CHECK, lowercase snake_case names, an index on every foreign key
  column (unless a key or index already starts with it), short transactions, no N+1 queries, keyset
  pagination, EXPLAIN before guessing.
- **Keep `varchar(n)` instead of `text`** for bounded strings: Oracle needs a length, and the
  same value must be valid on both databases. Long free text is `text` (Postgres) / `clob`
  (Oracle).
- **No row-level security (RLS).** Only the Spring API connects, as one application user, and
  it enforces who sees what. RLS would need an Oracle twin (VPD) and protects nothing extra here.
- **No idempotent `DO $$ ... $$` blocks** in migrations: Flyway runs each versioned migration
  exactly once.
- Postgres-only features (partial or GIN indexes, `ON CONFLICT`, advisory locks, `SKIP LOCKED`)
  need an Oracle equivalent in the twin migration or behind the native-SQL interface.

## Updating a vendored skill

Copy the new release over its folder, keep its `LICENSE`, and update the commit in the table.
Pick a release at least two weeks old. For `shadcn`, delete the `allowed-tools` line from
`SKILL.md` again: it would let an agent run `shadcn@latest` without asking. For
`supabase-postgres-best-practices`, put our shorter `description` back (queries, indexes and slow
databases only): the original claims every migration, and those start with `database-design`.
