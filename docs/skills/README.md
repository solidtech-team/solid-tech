# Skills

Task-specific guides for contributors and AI coding agents. Each folder is an
[Agent Skill](https://agentskills.io): a `SKILL.md` plus reference files. Read the matching skill
before doing that kind of work.

| Skill | Use it when | Source |
| --- | --- | --- |
| [`supabase-postgres-best-practices`](supabase-postgres-best-practices/SKILL.md) | Writing or changing SQL, migrations, indexes or queries that run on PostgreSQL | [supabase/agent-skills](https://github.com/supabase/agent-skills) v0.1.9, MIT (see its `LICENSE`) |

## How we apply the Postgres skill here

The skill is written for PostgreSQL. Every schema change in this repo ships for Oracle 23ai too
(`apps/api/AGENTS.md`), so apply it with these project rules:

- **Follow it for:** `bigint generated always as identity` keys, `timestamptz`, `numeric` money,
  enums as strings with a CHECK, lowercase snake_case names, an index on every foreign key
  column, short transactions, no N+1 queries, keyset pagination, EXPLAIN before guessing.
- **Keep `varchar(n)` instead of `text`** for bounded strings: Oracle needs a length, and the
  same value must be valid on both databases. Long free text is `text` (Postgres) / `clob`
  (Oracle).
- **No row-level security (RLS).** Only the Spring API connects, as one application user, and
  it enforces who sees what. RLS would need an Oracle twin (VPD) and protects nothing extra here.
- **No idempotent `DO $$ ... $$` blocks** in migrations: Flyway runs each versioned migration
  exactly once.
- Postgres-only features (partial or GIN indexes, `ON CONFLICT`, advisory locks, `SKIP LOCKED`)
  need an Oracle equivalent in the twin migration or behind the native-SQL interface.

To update a vendored skill, copy the new release over its folder and note the version here.
