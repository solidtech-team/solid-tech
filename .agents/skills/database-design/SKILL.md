---
name: database-design
description: How Solid Tech designs a table and writes its migration for Oracle and PostgreSQL. Load it BEFORE any change to docs/database/solid-tech-store.dbml or a file under db/migration - a new table or column, a key, index or CHECK, a rename, a changed enum value, a dropped column, or data that must be filled in. Covers the order of work, design choices, tables that already hold rows, where Oracle differs, a worked example and a checklist. Not for Java (use spring-api) or for tuning a query (use supabase-postgres-best-practices).
---

# Designing and migrating tables

`docs/business-flow.md` and the `AGENTS.md` files win over this skill. Two things live elsewhere, so
read them there:

- **Types and names:** the type table and the naming rules in `apps/api/AGENTS.md`, "Data and money".
- **Which Postgres advice we follow:** "How we apply the Postgres skill here" in
  `.agents/skills/README.md`.

## Order of work

1. **Business rule.** Read the `docs/business-flow.md` section for the module. If it doesn't say what
   to store, or what "empty" means, ask; don't design around a guess. Write the answer in the guide in
   the same PR.
2. **DBML.** Find the table in `docs/database/solid-tech-store.dbml`. It is the target: copy its
   columns, CHECKs and names. If the change isn't there, stop and get Sothcheat's OK, then change the
   DBML in the same PR.
3. **"Schema changes not yet in the database"** in `docs/business-flow.md`. Find your story's row, and
   check that no other story ships part of the same table. Migrate only your row. No row? The change is
   newer than the list: don't add one.
4. **Both migrations,** same file name, one in `db/migration/oracle/` and one in
   `db/migration/postgresql/`. Start with a comment: the story, what changes and why. Never edit a
   merged migration, and don't count on one that is still in someone else's PR.
5. **Entity.** Every column mapped with the migration's `nullable`, `length`, `precision` and `scale`
   (`spring-api`, `references/module.md`).
6. **Tests on both databases:** `./mvnw verify`, then `./mvnw verify -Dtest.db=oracle`. If the table can
   hold rows, also do the check by hand below.
7. **Delete your row** from "Schema changes not yet in the database" in the same PR. If you shipped only
   part of it, leave the rest.

## Design choices

- **Primary key:** a `bigint` identity `id`. A pure link table uses its two foreign keys as the key
  (`variant_images`). A table with one row fixes its id with a CHECK (`cny_balance_lock`).
- **Foreign key:** always a real constraint, without `on delete`, because we don't delete the rows it
  points to. (`spring_session_attributes` cascades: Spring Session deletes its own rows.)
- **Index for each foreign key,** unless a primary key, unique constraint or index already starts with
  that column. The key `(variant_id, option_value_id)` on `variant_option_values` covers `variant_id`;
  `option_id` and `option_value_id` need their own. Oracle refuses a second index on the same columns.
- **Other indexes** only for a filter or sort that a screen or job in your story uses.
- **CHECK** what must be true for every row, whoever writes it: money not below zero, quantity above
  zero, allowed enum values, columns that are filled together (`batches_costed_check`). A rule that
  needs another row or table goes in the service.
  The DBML doesn't repeat the CHECK of an enum column; the migration always has it
  (`<table>_<col>_check`).
- **Nullable** only when "no value" means something, and the DBML note says what: null
  `products.low_stock_threshold` means "use the store setting". Otherwise `not null`.
- **Default** only when it is right for every new row (`is_active` true), never to get past an error.
- **Archive, don't delete:** `is_active boolean default true not null`.
- **History rows are only added.** `stock_movements` and `order_events` have no `updated_at` and no
  `is_active`. A mistake gets a new, correcting row.
- **Snapshots:** an order line keeps its own copy of the name, price and cost, so editing a product
  never changes an old order.
- **Money** is `decimal(10,2)`. **Costs** keep 4 decimals (`avg_cost`), so the weighted average doesn't
  drift; the **CNY rate** keeps 6 and **weights in kg** keep 3. Use the precision the DBML gives, and
  round only for display.

## Tables that already hold data

Assume the table has rows. If nothing in the app can write to it yet, say so in the migration's comment.
When old rows need a value that the guide doesn't give, ask; never invent one.

**Add a required column.** If one value is true for every old row and is also the right default for new
ones, one statement does it: `default true not null`. Otherwise:
1. add the column without `not null`;
2. fill the old rows with an `update` (`set x = case when is_current = true then 'a' else 'b' end` when
   they don't all get the same value);
3. set `not null`;
4. add its CHECK, foreign key and index.

**Add a unique rule or a CHECK.** Old rows may already break it. Look first, for example
`select product_id, count(*) from t group by product_id having count(*) > 1`. If any do, ask what to do
with them.

**Rename** in one step; our single API runs the migration when it starts, so nothing still reads the
old name.
1. `alter table t rename column a to b`, or `alter table t rename to u`.
2. Rename every constraint and index named after the old column or table. A name about a topic
   (`product_links_replaced_check`) stays. The database updates the text of a CHECK itself; in the DBML
   you change it.
3. In the Oracle file only, also rename the index behind each renamed primary key or unique constraint
   (`alter index t_pkey rename to u_pkey`). PostgreSQL has already renamed it and would fail.
4. Search the repo for the old name, in snake_case and camelCase: entity, JPQL, SQL in tests. Renaming the
   API's field too is a contract change; do it only if your story says so.

A column in a `case` or `desc` index needs one more step on Oracle, for a rename and for a new precision:
see "Where Oracle differs".

**Change the allowed values of an enum.** Drop the CHECK, `update` the rows that hold a removed value,
then add the CHECK with the new list. Change the Java enum in the same PR: an old value with no constant
fails when it is read. In `stock_movements` and `order_events`, never update the rows; the old value stays
allowed.

**Drop a column.**
1. In both files, first drop each constraint and index that uses the column, by name.
2. Drop the column.
3. Create again what the other columns still need.

**Change precision.** Safe when the total digits grow at least as much as the decimals: `avg_cost` went
from `(10,2)` to `(12,4)`. If digits would be lost, stop and ask.

**Check it by hand.** The tests start with an empty database, so they never run your migration over rows.
On each local database: start the API on `main`, add rows in the app, then start it on your branch and
look at them. Also try a row that each new rule must refuse. If you edit the migration after it ran,
Flyway refuses to start: reset the databases (README, "Reset to empty databases"; it clears both), add
the rows again and rerun.

## Where Oracle differs

- **Each DDL statement commits on its own,** along with any `update` before it. PostgreSQL undoes a
  failed migration; Oracle keeps the first half. So put what can fail (`not null`, a CHECK, a unique
  index) first, then renames, and what can't be undone (a dropped column) last. After a failure, reset
  your local database. On a database whose data matters, stop and ask Sothcheat.
- **An empty string is NULL.** `''` in a `not null` column, or in one with a CHECK like
  `note is not null`, fails on Oracle and passes on PostgreSQL. Have the service turn a
  blank into null before saving, so both behave the same.
- **No partial indexes.** For a rule such as "unique unless cancelled", wrap **every indexed** column in a
  `case`, each in its own brackets, in both files. Columns that are only part of the condition stay
  inside the `when`. Name it after what is unique, `<table>_<topic>_key`:

  ```sql
  create unique index china_orders_platform_order_no_key on china_orders (
    (case when status <> 'cancelled' then platform end),
    (case when status <> 'cancelled' then platform_order_no end)
  );
  ```

  PostgreSQL needs the brackets. Oracle needs every column wrapped, because of the next rule. Such an
  index doesn't count as the foreign key's index.
- **Unique over several columns, one of them null:** Oracle still compares the others, so a second
  `('x', null)` is refused. PostgreSQL accepts it. When all of them are null, both accept it.
- **A column inside a `case` or `desc` index** (`cny_topups_topped_up_on_idx`): Oracle refuses to change
  its type (ORA-30556), and to rename it when the index is `desc` (ORA-00900, which doesn't name the
  index). Drop the index, make the change and create it again, in both files.
- **A boolean inside a `case` index: write `is true`,** as in
  `((case when is_current is true then product_id end))`. With `= true` or the bare column, Oracle
  23.26 later fails every `rename column` and `drop column` on that table with ORA-00600. If an index
  already has it, drop the index, make the change, and create it again. A CHECK may use `= true`.

Some changes give no error on one database and do harm there:

| Change | PostgreSQL | Oracle |
| --- | --- | --- |
| Drop a column used by a CHECK or unique over several columns | drops that rule, says nothing | refuses (ORA-12991) |
| Drop a column used by an index over several columns | drops the index, says nothing | drops the index, says nothing |
| Lower a column's decimals | rounds the saved values, says nothing | refuses (ORA-01440) |

## Worked example

**Made up, not a real story.** Each CNY top-up must say whether it was paid from `aba` or `cash`. Rows
exist, and Sothcheat said that every top-up so far was paid from ABA. A default would be wrong: new
top-ups must choose.

DBML (after Sothcheat's OK), a new enum and one column in `cny_topups`:

```
Enum topup_source {
  aba
  cash
}

  paid_from    topup_source  [not null, note: 'Where the USD came from']
```

`db/migration/oracle/V202612251500__cny_topups_paid_from.sql`:

```sql
-- EXAMPLE (#0): each top-up says where its USD came from. Every earlier one was paid from ABA
-- (Sothcheat, 2026-12-25). No default: a new top-up must choose.
alter table cny_topups add paid_from varchar2(30 char);
update cny_topups set paid_from = 'aba';
alter table cny_topups modify (paid_from not null);
alter table cny_topups add constraint cny_topups_paid_from_check check (paid_from in ('aba', 'cash'));
```

`db/migration/postgresql/V202612251500__cny_topups_paid_from.sql`:

```sql
-- EXAMPLE (#0): each top-up says where its USD came from. Every earlier one was paid from ABA
-- (Sothcheat, 2026-12-25). No default: a new top-up must choose.
alter table cny_topups add column paid_from varchar(30);
update cny_topups set paid_from = 'aba';
alter table cny_topups alter column paid_from set not null;
alter table cny_topups add constraint cny_topups_paid_from_check check (paid_from in ('aba', 'cash'));
```

Entity, with a Java enum `TopupSource { aba, cash }`:

```java
@Enumerated(EnumType.STRING)
@Column(name = "paid_from", nullable = false, length = 30)
private TopupSource paidFrom;
```

Checked: the old rows say `aba`; a row without `paid_from` and a row with `wing` are refused on both
databases.

## Before you open the PR

- [ ] A rule that was missing from `docs/business-flow.md` is written there.
- [ ] The table matches the DBML: columns, types, nullability, CHECKs, indexes and names. A change the
      DBML didn't have has Sothcheat's OK and is in the DBML.
- [ ] Both files exist with the same name and the same result, and no merged migration changed.
- [ ] Every foreign key has an index, or a key that starts with its column.
- [ ] Old rows: ran over real rows on both local databases, or the comment says why there are none.
- [ ] No value for old rows was invented, and no `stock_movements` or `order_events` row was updated.
- [ ] Dropped columns: their constraints and indexes are dropped by name in both files.
- [ ] A unique rule over a nullable column is tested with two rows on both databases.
- [ ] `./mvnw verify` and `./mvnw verify -Dtest.db=oracle` pass.
- [ ] The story's row, if it had one, is gone from "Schema changes not yet in the database".
