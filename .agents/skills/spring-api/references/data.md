# Money, time, stock, transactions and queries

Types and naming are in `apps/api/AGENTS.md` ("Data and money"); designing a table and writing its
migrations in the `database-design` skill; SQL craft in the `supabase-postgres-best-practices` skill
with the project notes in `.agents/skills/README.md`.
This file is about the Java side.

## Money

- `BigDecimal` everywhere: fields, parameters, records, calculations. Never `double` or
  `float`, not even for a percentage or an exchange rate.
- Create from a string or a long (`new BigDecimal("12.50")`, `BigDecimal.valueOf(3)`), never
  from a double. Compare with `compareTo`, not `equals` (`2.0` and `2.00` aren't `equals`).
- Every `divide` and every `setScale` names its `RoundingMode`. Which one is a business rule:
  `docs/business-flow.md` says it (KHR is suggested rounded up to the next 100 riel). If the
  guide doesn't say, ask; don't pick one.
- Keep the column's scale (2 for money, 4 for average cost) when storing.
- The formulas (line total, order total, delivery fee is the highest fee and never the sum,
  landed cost, weighted average cost) are in the guide; write each one once, in the module that
  owns it, and call it from there.

## Time

- Timestamps are `Instant` (UTC) in Java and `timestamptz` / `timestamp with time zone` in the
  database. Dates without a time are `LocalDate`.
- The business day (delivery orders after 19:30 count for the next day) and "now" belong to
  `platform/time`. It is empty today: if your story needs the current time or the business day,
  ask Sothcheat before writing it, so it is built once there and tests can set the clock. Never
  `LocalDate.now()` or `Instant.now()` scattered in business logic.

## Stock

- Stock changes only through a stock movement row with a reason, in the same transaction as the
  `stock_on_hand` change, and only inside the inventory module. Other modules call its service.
- Never read-then-write stock. Change it with one guarded `@Modifying` JPQL update that changes
  nothing when there isn't enough, then check the returned row count:

  ```java
  @Modifying
  @Query(
          """
          update ProductVariant v
          set v.stockOnHand = v.stockOnHand - :quantity
          where v.id = :id and v.stockOnHand >= :quantity
          """)
  int takeStock(@Param("id") Long id, @Param("quantity") int quantity);
  ```

  Two sales of the last unit then can't both succeed. (The entity's real name comes with the
  inventory stories; the shape is the point.)
- Sell available stock: on hand minus active reservations.

## Transactions

- A transaction starts at a public service method and covers everything that must change
  together. Keep it short: no HTTP calls, Telegram messages or file uploads inside it; do those
  after it commits.
- `@Transactional` works through Spring's proxy: a call from one method of the service to
  another method of the **same** service doesn't start a new transaction. Use a separate bean or
  a `TransactionTemplate` when you really need one (see `CategoryService.create`).
- Reads use `@Transactional(readOnly = true)`.

## Queries

- No query inside a loop (N+1). Load what the loop needs in one query (`findAllById`, an `in`
  query, a projection that counts per group) and look it up in a map.
- Lists that grow take `?page=&size=&sort=` (the contract's paging parameters), map to a
  `Pageable`, and have a stable sort (add `id` as the last sort key).
- Each new filter or sort column has an index in the migration.
- Fetch only what the response needs: a projection for a summary, not every entity in a table.
