---
name: review-pr
description: Reviews a Solid Tech pull request, branch or diff before it is merged. Checks that it builds what its issue and approved plan say, that it keeps the project's non-negotiable rules (both-database migrations, money as BigDecimal, no cost for employees, archive never delete, contract first, module boundaries, design tokens, no AI attribution), looks for real bugs, runs the checks CI runs, and writes one ranked report. Use it when asked to review a PR or code, and on your own branch before opening a PR.
---

# Review a pull request

This review does what Sothcheat does before merging, so most problems are fixed before he
reads the PR. It answers three questions, in this order:

1. **Is it the right thing?** It builds what the issue and the approved plan say, nothing
   more and nothing less.
2. **Does it keep our rules?** The non-negotiable rules in `AGENTS.md`, checked one by one.
3. **Does it work?** Real bugs: wrong results, crashes, races, missing tests.

Style is not your job: Spotless, `pnpm check` and `pnpm lint:tokens` already decide it.

## Two modes

- **Self-review (the author, before opening the PR):** review your branch, fix every
  "Must fix", then list anything you left open in the PR and tick its "review-pr" checklist line.
- **Review (someone else's PR):** report only. Don't approve, merge, push, or comment on
  GitHub unless the person asks. If they ask you to post comments, write them as plain review
  comments: no "Generated with", no `Co-Authored-By`, no AI tags (rule 9).

## 1. Gather

Review a PR (`<n>` = PR number):

```bash
gh pr view <n> --json number,title,body,headRefName,baseRefName,closingIssuesReferences,files,commits
gh pr diff <n>
gh pr checks <n>
```

Review your own branch:

```bash
git fetch origin
git diff origin/main...HEAD --stat
git diff origin/main...HEAD
git log origin/main..HEAD --format='%h %s%n%b'
```

To run the checks on someone else's PR without touching your own work, use a worktree:
`git worktree add ../review-<n> origin/<headRefName>` (remove it afterwards with
`git worktree remove ../review-<n>`).

Then read, before judging any code:

- The issue (`gh issue view <issue>`): acceptance criteria, **Builds**, **Owner**.
- The PR's **Plan** section, or the "Approved plan" comment on the issue
  (`gh issue view <issue> --comments`).
- The `docs/business-flow.md` sections for the module, and the `AGENTS.md` of every app the PR
  touches (root, `apps/api/`, `apps/admin/`, `apps/storefront/`, `packages/ui/`).
- For schema changes: the table in `docs/database/solid-tech-store.dbml` and the row for this
  story in business-flow's "Schema changes".

If there is no linked issue or no plan, that is the first finding.

## 2. Is it the right thing?

Make a table: one row per acceptance criterion and per plan item.

| Item | Done? | Evidence (file:line or test name) |
| --- | --- | --- |

- **Done** only with evidence: the code that does it, and a test that proves it. "Looks
  plausible" is not evidence.
- Every part listed in **Builds** is there (an "API + admin app" story with no screen is not
  done). `Closes #n` only when every criterion is done; otherwise `Part of #n`.
- **Out of scope:** files outside the story's module, extra features, refactors of code the
  issue doesn't touch, and anything on AGENTS.md's "store decided against" list (SKU, barcode,
  scanning, card payments, customer login, JWT, Khmer UI, dark storefront or POS, deleting
  products, variants, staff or movements).
- **Business rules:** compare behaviour with `docs/business-flow.md`, not with what seems
  sensible. A rule the code had to invent (a case the guide doesn't cover) is a question for
  Sothcheat, not a finding you settle.

## 3. Does it keep our rules?

Run the greps on the diff (`gh pr diff <n>` or `git diff origin/main...HEAD`) and read every
hit. A hit is a lead, not a verdict.

| Rule | How to check |
| --- | --- |
| **Migrations ship twice** | Every new file under `db/migration/postgresql/` has a twin with the same name under `db/migration/oracle/`. Names match `V<yyyyMMddHHmm>__<what>.sql`. No merged migration is modified (`git diff --name-status origin/main...HEAD -- '*db/migration*'` shows only `A`). The tables end in the DBML's shape, CHECK names included. Postgres-only features (partial index, `ON CONFLICT`, `SKIP LOCKED`) have an Oracle equivalent. |
| **Money is `BigDecimal`, decimal strings in JSON** | Added lines matching `\b(double\|float\|Double\|Float)\b` in Java; `parseFloat`, `Number(`, `+price`, or arithmetic on money in TypeScript (clients display money; only the server calculates it). Money in `contracts/openapi.yaml` is a string. |
| **Employees never get cost or profit** | Added `cost`, `avgCost`, `unitCost`, `landed`, `margin`, `profit` in `contracts/openapi.yaml` schemas or Java response types. Each one must be reachable only from admin-role responses; a public (`/api/v1/public/**`) or employee response with one is a Must fix. |
| **Archive, never delete** | `@DeleteMapping`, `delete:` in the contract, `.delete(`, `deleteById`, `DELETE FROM` on products, variants, staff or stock movements. |
| **Stock only through movements** | Any write to `stock_on_hand` (`setStockOnHand`, `stock_on_hand =`) outside the inventory ledger, or without a `stock_movements` row in the same transaction. Stock can't go below zero, enforced atomically (not read-then-write). |
| **Contract first** | A new or changed endpoint has its change in `contracts/openapi.yaml`; the controller `implements` the generated interface. Nothing under `packages/api-client/src/generated/` or `target/` is committed. |
| **Modules through services** | An added `public` on an entity, repository, controller or mapper; an `import com.solidtech.api.<other module>.` of anything but that module's service and the types it returns. |
| **Errors** | New errors use `ApiException(status, "CODE", detail)`; a new code has its message in `packages/api-client/src/problem-messages.ts` with a test line. Screens never show `detail`: forms use `applyFieldErrors` and `ErrorSummary`, actions use `toast.error(problemMessage(error))` from `@solid-tech/ui`. |
| **Frontend state** | Server data comes from the generated TanStack Query hooks, not raw `fetch`. Zustand stores hold only ids and quantities, never names, prices or stock. Filters live in URL search params validated with Zod. |
| **Design tokens** | `pnpm lint:tokens` passes. New UI matches its artboard and `DESIGN.md`; a size or colour that isn't a token is a finding. |
| **Spacing** | Screens follow "Keeping things apart" in `DESIGN.md`: prices drawn by the shared Price component (8px after "From"), 32px between table columns, number columns last and right-aligned, no table that scrolls sideways or cuts off a column. Look at the screen with an 80-letter name at 375, 1024 and 1440px. |
| **No secrets** | No `.env` file, and no added line like `password = "…"`, `token: "…"`, `apiKey` with a literal value. |
| **No AI attribution (rule 9)** | `git log origin/main..HEAD --format=%B` and the PR body: no `Co-Authored-By` for an AI tool, no "Generated with", no robot emoji footer. Code comments too. |
| **API code shape** | Java follows the `spring-api` skill: package-private entity, repository and controller; services take plain values and return their own records; one `find<Thing>` for load-or-404; `@PreAuthorize` on admin-only methods with an employee-403 test; tests through `MockMvcTester` on `TestDatabase`. Code that reads differently from the skill's examples is a Should fix. |
| **Commits and branch** | Branch `<type>/<issue>-<slug>`; Conventional Commits `type(scope): summary`. |

## 4. Does it work?

Read the changed code as its user would hit it. Check at least:

- **Each acceptance criterion's edge cases**: empty, zero, the last unit, a duplicate submit,
  an archived item, an employee instead of an admin.
- **Money:** totals follow the guide's formulas (line total, order total, landed cost, weighted
  average, the delivery fee is the highest fee and never the sum). Scale and rounding stay the
  same from database to JSON.
- **Time:** business day and the 19:30 cutoff come from `platform/time`, not `LocalDate.now()`
  or `new Date()` scattered in code. Timestamps are `Instant` (UTC).
- **Concurrency:** two checkouts or two POS sales on the last unit; a retried request with the
  same `Idempotency-Key`.
- **Transactions:** everything that must change together is in one `@Transactional` service
  method; nothing slow (HTTP calls, Telegram) inside it.
- **Access:** staff endpoints need a session; admin-only actions check the role in the API, not
  only in the screen.
- **Queries:** no N+1 (a query inside a loop), paging on lists, an index for each new
  filter (see `.agents/skills/supabase-postgres-best-practices/`).
- **Tests:** each acceptance criterion has a test that would fail without the change.
  Integration tests use `@Import(TestDatabase.class)` and name no database, so they run on both.

## 5. Run the checks

```bash
pnpm install                                   # if dependencies changed
pnpm check && pnpm test && pnpm lint:tokens && pnpm lint:design
(cd apps/api && ./mvnw -q verify)                    # PostgreSQL, needs Docker
(cd apps/api && ./mvnw -q verify -Dtest.db=oracle)   # Oracle, slower
```

For someone else's PR, `gh pr checks <n>` shows CI, which runs all of these on both
databases. If CI is green, run locally only what you changed or doubt. Never say a check
passed if you didn't run it or see it pass: write "not run" instead.

## 6. Report

Write one report, most serious first. Every finding has a place (`file:line`), what goes wrong
for whom, and the fix. No praise, no summary of the diff, no style comments.

```markdown
## Review of #<n>: <title>

**Verdict:** Ready to merge / Needs changes / Wrong thing built

### Plan and criteria
| Item | Done? | Evidence |
| --- | --- | --- |

### Must fix (breaks a rule, a criterion or the build; a real bug)
1. `path/File.java:42`: <what goes wrong, for whom>. Fix: <what to change>.

### Should fix (risky or unclear, not wrong yet)
1. ...

### Questions for the owner or Sothcheat
1. <a rule the code had to guess>

### Checks
- pnpm check: pass / fail / not run
- pnpm test: ...
- ./mvnw verify (postgres): ...
- ./mvnw verify -Dtest.db=oracle: ...
- CI: <gh pr checks summary>
```

"Ready to merge" means: every criterion has evidence, no Must fix is left, and the checks
pass. If you are unsure whether something is a bug, put it under Should fix or Questions:
don't present a guess as a fact.
