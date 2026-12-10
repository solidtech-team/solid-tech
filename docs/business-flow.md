# How Solid Tech Works — Business Flow Guide

The store's business rules: what the system must do and why. Every rule here is decided by the store.

> **Source of truth.** This file replaced the claude.ai draft on 2026-12-06. Change a rule only through a PR
> that Sothcheat approves. If code, an issue, the DBML or a comment disagrees with this file, this file wins:
> stop and ask Sothcheat instead of picking one.

## How to read this guide

This guide explains how the store works, so we build the right thing before writing code. Read **Big picture** first, then your own sections, then any section your module touches.

- Each section names who builds its stories. One person builds each story end to end (API and screen); the **Owner** line on the issue decides.
- Every rule is decided. A case this guide doesn't cover is **not** yours to decide in code: ask Sothcheat, then add the answer here.
- Names in `code` match the database schema (`docs/database/solid-tech-store.dbml`). The DBML already has every rule here; the database catches up story by story, see [Schema changes](#schema-changes-not-yet-in-the-database).
- User stories in the backlog are written from this guide. If a story and this guide disagree, ask Sothcheat.
- Questions or corrections: message Sothcheat on Telegram.

## Big picture

Solid Tech sells tech accessories in Phnom Penh: monitor arms, mice, keyboards, controllers, cables, speakers, headphones, desks, chairs, monitor stands and light bars. No computers or computer parts.

**The problem:** staff answer 10+ Telegram chats a day just to tell people price and stock. Sales are recorded in a Telegram group with a Python bot, so there is no reliable stock count, cost or profit data.

**The fix:** one system with three parts on one API.

| Part | Used by | What it does |
| --- | --- | --- |
| Storefront (website) | Customers | Browse products, prices and live stock; build a cart; check out, then finish in Telegram |
| Admin app | Admins and the employee | Products, stock, POS for walk-in sales, orders, stock arrivals, returns, reports |
| API + database | Both apps | Holds every rule: stock, prices, money, who may see what |

**People and what they can do:**

| Role | Who | Can | Can't |
| --- | --- | --- | --- |
| Admin | Sothcheat and his sister | Everything: products, cost and sale price, suppliers, stock, orders, discount approval, staff, profit reports. Admins also sell. | — |
| Employee | 1 account today | Chat with customers, handle orders, POS sales, pack orders, record stock arrivals (quantities only), correct counts with a reason, see own sales totals | See cost or profit anywhere |
| Customer | No account | Shop on the website; identified by phone number | Log in |

**Three ways an order arrives**, all stored in the same `orders` table with a `channel`:

1. `website`: the customer checks out on the storefront, and a pre-filled Telegram message with links to the products opens; payment happens in Telegram.
2. `walk_in`: a customer buys in the shop at the POS.
3. `telegram`: a customer orders by chatting in Telegram without the website; staff type the order in once it's paid.

## Catalog — owners: Sophorn, Koemseng and Sothcheat (one per story)

Every item we sell is a **variant**. Price and stock live on the variant, not on the product.

| Level | Table | Example |
| --- | --- | --- |
| Category | `categories` | Mice (can have a parent: Gaming mice under Mice) |
| Product | `products` | Smallwolf Mouse: description, warranty days, optional flat delivery fee, thumbnail |
| Option | `product_options` | Color, Size, Length (each product defines its own) |
| Option value | `option_values` | Black, White · 1m, 0.8m |
| Variant | `product_variants` | Smallwolf Mouse / Black: price, stock |

A product with no options still gets **one default variant**, so everything sold is always a variant.

**Worked example:** a USB-C cable with Color (Black, White) × Length (1m, 2m) gives 4 variants. The 1m and 2m can have different prices. Black and White usually share a price, but each has its own stock.

**Product groups** (`product_groups`) link products that are tiers of the same item. "Smallwolf Mouse" and "Smallwolf Mouse Pro" are two products in one group, so the storefront can say "Also available: Pro". Curved versions of a product are separate products too.

**Photos:** each product has a photo pool (`product_images`). Upload a photo once, then link it to variants in order (`variant_images`). Colors usually get their own photos; lengths reuse their color's photos. The product's thumbnail is the photo shown in listings.

**Rules:**

- **Archive, never delete.** Archived products and variants (`is_active = false`) disappear from the storefront and POS but stay in orders and reports. The admin screen has Archive / Unarchive, no Delete.
- No SKU or barcode: we're a small store, and labelling every item isn't worth the work. The POS and admin find an item by searching its product name and variant (for example "smallwolf black").
- `avg_cost` on the variant is admin-only. The catalog API never sends cost to the storefront or to the employee.
- Stock (`stock_on_hand`) is never typed in on a catalog screen. It only changes through stock movements (next sections).

## Bundles — owner: Sophorn

A bundle is a deal shown on the storefront: real variants sold together for one bundle price. A bundle never has its own stock.

- `bundles`: name, optional start and end dates, active flag. No fixed bundle price: it's calculated from the items.
- `bundle_items`: which product, how many, and either a fixed variant or **empty = the customer picks** (for example "any color"), plus how much discount that item gets per unit (often $0).
- **Free gift = the gift item's discount equals its full price.** Mouse $25 + mousepad $5 with a $5 discount on the mousepad = $25: the mousepad is free.
- A bundle can be bought only if every item in it is available (see Reservations).

**When a bundle is ordered:** one `order_bundles` row keeps a snapshot of the bundle's name and calculated price, and groups the real `order_items` under it. Stock moves for each real variant. Each line's `discount_amount` is the discount set on that bundle item, so reports show exactly where the discount went.

Example (the store's own): EDX Pro earphones $12 + dongle $3 = $15. The admin gives the dongle a $1 discount, so the bundle shows $14 and "the dongle only costs $2". If the earphones' price changes later, the bundle total follows automatically.

**Decided:** no automatic rule. When creating a bundle, the admin chooses which items get a discount and how much (per unit). The bundle price is the items' prices minus those discounts. This also works when the customer picks a variant with a different price, such as a 1m or 2m cable.

## Stock ledger — owner: Sothcheat

Stock is never typed in directly. Every change is a row in `stock_movements`, and `stock_on_hand` is a running total kept equal to the sum of those rows.

Each movement records: the variant, the change (+ in, − out), the stock after it, a reason, what caused it, who did it and when.

| Reason | When it happens | Change | Linked to |
| --- | --- | --- | --- |
| `received` | A stock arrival is recorded | + | receipt line |
| `sale` | An order is confirmed, or a walk-in sale completes | − | order line |
| `sale_cancelled` | A cancelled order's goods come back, including a parcel returned mid-delivery | + | order line |
| `return_restock` | A change-of-mind return that is complete and undamaged | + | return |
| `warranty_replacement` | A new unit is given for a defective one | − | return |
| `damaged` | A unit is found broken in the store | − | note required |
| `gift` | A giveaway outside any order | − | note |
| `count_correction` | A physical count differs from the system | + or − | note required |

**Rules:**

- The movement row and the new `stock_on_hand` are saved in the same database transaction. They can never disagree.
- Stock can never go below zero (see Reservations and overselling).
- Movements are never edited or deleted. A mistake is fixed with a new movement.
- The employee may record a count correction with a reason. Admins are notified of every manual change (`damaged`, `gift`, `count_correction`).

**Example:** 10 black mice on hand. A walk-in buys 2: `sale` −2, stock 8. Sunday's count finds 7: `count_correction` −1, note "1 missing after Sunday count", stock 7.

**Decided:** manual changes should be rare. Each one shows in a list in the admin app, and later also sends a Telegram message to the admins (a Should story; see [Not in v1](#not-in-v1)).

## Reservations and overselling — owner: Sothcheat

A website order holds its items for 30 minutes, so nobody else can buy the same last unit while that customer messages us on Telegram.

**Two stock numbers:**

- **On hand** = physically in the store (`stock_on_hand`).
- **Available** = on hand − active reservations that haven't expired. The storefront and the POS show and sell *available*.

**Flow:**

1. The customer checks out on the website. The order is `pending`, and each item gets a `stock_reservations` row that expires in 30 minutes (setting `reservation_minutes`).
2. Staff see the Telegram message and click **Acknowledge**. The order becomes `acknowledged` and the hold is extended to 19:30 that day (setting `acknowledged_hold_until`) while we wait for payment.
3. The customer pays, or pay-on-delivery is agreed. The order becomes `confirmed`, the reservation becomes `converted`, and a real `sale` movement takes the stock.
4. If nobody acts before the hold ends, the reservation and the order become `expired`, and the stock is available again.

**Rules:**

- **Online reservations win over walk-ins.** If the last unit is reserved, the POS can't sell it.
- The employee can **ask to release** a reservation for a walk-in customer, the same way as a discount: they tap **Ask to release**, the bot posts the order code and item to the admin group, an admin replies in the chat, and the employee releases it, picking the admin who decided and a reason. The reservation becomes `released`.
- A release works only on a `pending` or `acknowledged` order with no payment recorded. The bot's message shows the order's status and how long its hold has left, so the admin can judge.
- The released item is taken off the website order, and its total and delivery fee are recalculated; if the item is part of a bundle, the whole bundle comes off. An order left with nothing becomes `cancelled` (reason: released for a walk-in). The release dialog reminds staff to tell the customer in Telegram, with a line to copy that gives the new total. When the customer pays, Confirm always works, because the order holds only what is reserved for it. If they still want an item that came off, staff enter it as a new Telegram order.
- An expired order can be **reactivated** if the stock is still available. That creates a new reservation. Reactivation is all-or-nothing: if any item is no longer available, it's refused, and staff enter a new Telegram order for what's left once the customer pays.
- **No overselling, enforced by the database.** Taking stock is one atomic step that only succeeds if enough is available (or the variant row is locked while checking). If two checkouts race for the last unit, one succeeds and the other gets "out of stock".

**Example:** 1 black mouse left. Customer A checks out at 14:00, so it is reserved until 14:30. A walk-in at 14:10 wants it; the POS shows 0 available. The employee requests a release; the admin declines because A has already messaged. A pays at 14:20, and the reservation becomes a sale.

**Decided:**

- Acknowledging extends the hold to 19:30 only when it happens before 19:30. After 19:30 there is no extension; the normal 30-minute hold applies.
- A customer who pays within the hold goes straight to `confirmed`, at any hour. Most customers shop at night.
- If nobody replies in time (say a 1:00 order while we sleep), the order expires. When the customer messages again with the order code, staff click **Reactivate**, which reserves the stock again if it's still available.

## Website orders and the Telegram handoff — owners: Sothcheat (checkout), Sophorn (cart)

The website never takes payment. It saves the order, then hands the customer to Telegram to finish.

1. The customer browses and builds a cart. The cart lives in the browser (localStorage); prices shown always come from the server.
2. At checkout they enter a phone number (required), name and Telegram username (optional), and choose pickup or a delivery method with an address.
3. The server re-checks every price and the stock, calculates the totals, creates the order (`channel = website`, `status = pending`), reserves the stock and returns an **order code**.
4. The storefront opens Telegram with a pre-filled message: the order code, the items with links to their product pages, and the total. The cart is cleared.
5. The conversation continues in Telegram. Payment is settled there, and staff update the order in the admin app.

**Rules:**

- A customer is identified by phone, normalised to international format: 0978704822 becomes +855978704822. The same phone means the same `customers` row; name and Telegram username are updated if given.
- The browser never decides a price or a total. The server does, every time.
- The checkout request carries an `Idempotency-Key`, so a double click or a network retry creates one order, not two.
- The order code is shown in the Telegram message and on the receipt, and staff use it to look up the order (and later its warranty).

**Decided:** `ST-YYMMDD-NNNN`, for example `ST-261128-0042`: store, date, then the order's number that day (back to 0001 each day).

## Walk-in POS and Telegram-entered orders — owners: Sophorn (POS), Sothcheat (Telegram orders)

A walk-in sale is finished in one go at the POS; a Telegram order is typed in by staff and then follows the normal order flow.

**Walk-in at the POS** (`channel = walk_in`):

1. Staff search the product name and add items. The customer's phone is optional; anonymous walk-ins are allowed.
2. A discount is decided by an admin (see Discounts).
3. Take payment. It can be split, for example $20 cash + $15 ABA, in USD or KHR.
4. Complete: the order is created directly as `completed`, `sale` movements take the stock, and a receipt with the order code is shown.

The POS sells only **available** stock, so a unit reserved by a website order can't be sold. Walk-ins count on the calendar day in reports.

**Telegram order** (`channel = telegram`): a customer orders by chatting. Staff enter it in the admin app with the customer's phone and delivery details, much like a website checkout done on the customer's behalf. The staff member who enters it is credited with the sale.

**Decided:** a Telegram order is entered only once the customer has paid, so it goes straight to `confirmed` with no reservation. If the customer asks us to hold an item, staff can reserve it on request: the order is created as `acknowledged` and follows the same hold as an acknowledged website order (until 19:30 if made before 19:30, otherwise 30 minutes). Keeping automatic holds for website orders only nudges customers to use the website.

## Order lifecycle — owner: Sothcheat

An order moves through fixed statuses, and stock is only taken when it reaches **Confirmed**. Before that it is only reserved.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> pending: website checkout
    [*] --> confirmed: Telegram order, already paid
    [*] --> completed: walk-in at the POS
    pending --> acknowledged: staff acknowledge
    pending --> confirmed: paid within the hold
    acknowledged --> confirmed: paid, or pay on delivery agreed
    pending --> expired: 30 min pass
    acknowledged --> expired: hold ends (19:30)
    expired --> pending: Reactivate, if stock is available
    confirmed --> completed: hand-off to courier, or pickup
    confirmed --> cancelled: cancel
    completed --> cancelled: returned by courier, within 7 days
```

Stock leaves at `confirmed`; the sale counts once `completed`.

Website orders start at Pending; walk-ins jump straight to Completed; Telegram orders start at Confirmed; delivery and pickup orders are completed at hand-off.

| Status | Meaning |
| --- | --- |
| `pending` | Website checkout done; stock reserved 30 min; waiting for the Telegram message |
| `acknowledged` | Staff saw the message; hold extended while waiting for payment |
| `confirmed` | Paid, or pay on delivery agreed; the reservation becomes a sale movement |
| `completed` | Handed to the courier, picked up, or a walk-in paid. Only completed orders count as sales |
| `cancelled` | Stopped, or a parcel returned by courier within 7 days; any stock already taken comes back as `sale_cancelled` |
| `expired` | The hold ran out with no staff action |

**Rules:**

- Each order line saves a **snapshot**: product name, variant label, price and cost at sale time. Later price changes never change old orders.
- Completed orders are never edited. Before completion, fix by cancelling; after, through a return. The one exception: a delivery parcel returned by the courier within 7 days.
- Every change is written to `order_events`: who, when, before and after.
- `staff_id` (who gets credit for the sale) is set when someone handles a website order.

**Decided:** a paid order that hasn't left the store can be cancelled: its stock comes back (`sale_cancelled`) and staff record a refund payment in the method they pay back with (cash or ABA).

**Decided:** a delivery order is `completed` when it's handed to the courier. If the parcel comes back within 7 days, the completed order may be cancelled as "returned by courier": it restocks and reverses the sale (full rules in **Delivery**). There is no `out_for_delivery` or `packed` status: an order goes `confirmed` → `completed` when staff hand it to the courier or a pickup customer collects it, and the delivery's own status tracks the trip. A `confirmed` order can still be cancelled until then.

## Payments and currency — owner: Sothcheat

An order can be paid in several parts, in USD or KHR, and its payment status follows from the payments recorded against it.

- **Methods:** cash and ABA (customers scan our KHQR with any bank's app, but the money lands in our ABA account), plus `exchange_credit` (the value of a returned unit used toward a new order). No ACLEDA or Wing.
- **Split payments:** one order can have many `payments` rows. `payment_status` follows from them: unpaid → partially_paid → paid, and after refunds partially_refunded or refunded.
- **Currency:** each payment stores the amount in the currency paid, the exchange rate used and the USD value. The rate is a setting (usually 4100 KHR per USD), and each order also records the rate at the time it was made.
- **Refunds** are a payment row with `type = refund` and a positive amount.
- **Pay on delivery** is allowed only for Grab methods. The customer scans our KHQR when the driver arrives; the driver never handles cash.

**Example:** total $15.00. The customer pays 41,000 KHR in cash (= $10.00 at 4100) and $5.00 by ABA, so the order is paid.

**Decided:** the system suggests the KHR amount rounded **up** to the nearest 100 riel. Staff can change it to what the customer actually paid, because it sometimes depends on the situation.

## Delivery — owners: Koemseng (delivery methods), Sothcheat (order delivery)

What the customer pays us for delivery and what the courier charges us are two different numbers, and we track both.

| Method | Zone | Who pays the courier |
| --- | --- | --- |
| Pickup | pickup | nobody |
| HOU | Phnom Penh | shop |
| VET | province | shop |
| Grab, customer pays | Phnom Penh | customer pays the driver directly |
| Grab, shop pays | Phnom Penh | shop |

Each method (`delivery_methods`) has a default fee (charged to the customer) and a default cost (what the courier charges us). Only Grab methods allow pay on delivery.

**On each order** (`order_deliveries`):

- `fee_charged`: what the customer paid us for delivery.
- `cost_estimated`: the method's default cost.
- `cost_actual`: filled in later from the courier's report; includes the return trip if the parcel came back.
- Delivery profit = fee charged − actual cost.

**Flat fee:** some products have a fixed delivery fee anywhere. Monitor arms are $2, and that replaces the method's fee.

**Status:** `waiting` → `handed_to_courier` → `delivered`, or `returned` if the parcel comes back. We usually can't see a parcel on the road (only Grab has tracking), so the rules below keep this simple.

**Decided — how a delivery becomes delivered:**

| Way | When | Source |
| --- | --- | --- |
| Automatic (a best guess) | By the method's rule: HOU handed off before 12:00 → today 19:30, after 12:00 → next day 19:30; VET → next day 19:30; Grab → today 19:30 if staff forgot | `auto` |
| Courier cost entered | Sothcheat's sister enters the cost from the courier's success message | `courier_cost` (confirmed) |
| Staff | Marked by hand, e.g. from Grab tracking or because the customer said so | `staff` |

- Each method stores its rule (transit days + same-day cutoff time), editable in settings. An hourly job flips deliveries whose expected time has passed.
- A confirmation replaces a guess: entering the courier cost changes `auto` to `courier_cost` with the real date.
- **Returned by courier:** within 7 days of hand-off (a setting), staff can record that a parcel came back, even if it was auto-marked delivered, but not once a courier cost confirmed it. The order goes from `completed` to `cancelled` (reason: returned by courier), the item is restocked (`sale_cancelled`), the sale leaves the reports, a refund is recorded if the customer had paid (by default what they paid minus the delivery fee charged, since the courier was paid both ways; staff may change the amount with a reason, for example when the return was our fault), and admins are notified.
- A delivery delayed a day (courier couldn't reach the customer) needs no action: the sale already counted at hand-off, and a later return is still inside the 7 days.
- A parcel stuck longer than 7 days is rare: an admin handles it by hand with a note in the order history.
- Grab pay on delivery: the order is completed when the payment arrives, not at hand-off.

**Pickup orders:** no automatic rule. Staff may enter an expected pickup time if the customer gives one, and record the collected time when the customer comes, which completes the order. The automatic job skips pickup orders. Staff tell the customer in the Telegram chat when it's ready; there is no ready-for-pickup status.

**Decided:** take the highest fee, never add them up. The order's delivery fee = the largest of the method's fee and any item's flat fee. Arm + mouse, anywhere = $2. Customers who buy more save on delivery, which is good for repeat business.

## Discounts — owner: Sothcheat

Any discount outside a bundle is decided by an admin, and the system records who decided it and why.

- A staff discount is on the **whole order**: entered as an amount ($) or a percent (%). The server turns a percent into an amount and stores both.
- Every order discount records a short reason and **the admin who decided it** (picked from a list). Who typed it in is in the order history.
- Bundle discounts stay on each line (`discount_amount` on `order_items`) and need no approval.
- A free item given inside an order is a line with `is_gift = true` and price 0. It is still a `sale` movement, so stock stays correct.
- Line total = quantity × unit price − line discount. Order total = lines − order discount + delivery fee.

**Decided:** no approve or reject step inside the system, because a walk-in customer can't wait.

1. The employee taps **Ask for discount**. The bot posts the order (items, quantities, total) to the admin Telegram group.
2. An admin replies in the chat ("ok, $3 off" or "10%").
3. The employee enters the discount, picks the admin who decided and a short reason, and completes the sale.
4. After the sale the bot posts what was given: order code, amount, entered by, decided by. Admins also have a list of discounted orders.

There is no fixed spend rule; each case is decided in the chat. The bot steps are built in PLT-7 (#40) and ORD-10 (#73).

## Receiving and costing — owner: Koemseng

A stock arrival is recorded in two steps by two people, because the employee knows the quantities but only admins know the costs.

1. **The employee records the arrival.** A `stock_receipts` row with status `pending_cost`, one line per variant with quantity and supplier. Stock goes up right away (`received` movement), so it can be sold the same day. The current stock and average cost are captured on each line (`stock_before`, `avg_cost_before`).
2. **An admin costs it later.** They enter each line's unit cost and the delivery cost for that batch line. The receipt becomes `costed`, and the system works out the landed cost and the new average cost.

**Landed unit cost** = unit cost + (delivery cost ÷ quantity)

**New average cost** (the variant's `avg_cost`) = (stock_before × avg_cost_before + quantity × landed unit cost) ÷ (stock_before + quantity)

**Worked example:** 5 mice on hand at an average of $10.00. 10 arrive at $11.00 each, with $5.00 delivery for the batch.

- Landed unit cost = $11.00 + $5.00 ÷ 10 = $11.50
- New average = (5 × $10.00 + 10 × $11.50) ÷ 15 = $11.00

**Provisional costs:** a sale made between arrival and costing uses the old average, and its line is marked `cost_is_provisional`. Once the receipt is costed, those lines' costs are recalculated so profit is right.

**Rules:**

- The employee never sees cost: not on this screen, not in any API response.
- Suppliers (`suppliers`): name, phone, Telegram, note. Each product has a default supplier that pre-fills receipts; the real supplier is chosen per receipt line.
- Each receipt has a code, who received it and when, and who costed it and when.

**Decided:** provisional sales are recalculated with the **new average cost**. With average costing, old and new stock are mixed, so nobody knows which unit was sold (worked example in the comment).

## Returns and exchanges — owner: Sothcheat

A return is allowed only while the item is under warranty, and it is always its own record: completed orders are never edited.

Warranty end (`warranty_until` on the order line) = sale date + the product's warranty days. Staff find the sale by its order code.

| Type | Situation | Outcome |
| --- | --- | --- |
| `defect` | Broken within warranty | Replace with the same item (`warranty_replacement` −1). If it's out of stock, the customer picks another product at the same price, or a pricier one and pays the difference; picking a cheaper one forfeits the difference. Refund only if the customer insists. The broken unit is thrown away, so no stock comes in. |
| `change_of_mind` | Works fine; the customer wants something else | Staff inspect it. Complete and undamaged: back on sale (`return_restock` +1) and its value becomes credit toward another product. Only within 3 days of purchase, with a $2 exchange fee. Any damage, missing part or torn packaging: rejected, because it would now be second-hand. |

**Flow:** open → staff inspect and set the unit's condition → resolved (replaced, refunded or exchanged) or rejected.

**Exchange credit:**

- The customer pays any difference on the new order.
- If the new item is cheaper, the credit is capped at the new order's total and the customer forfeits the rest.
- The credit is an `exchange_credit` payment on the new order, with a matching refund row on the original order.
- Reports subtract `credit_amount` from sales, so the same money isn't counted twice.

**Examples:** a customer bought a $25 mouse and returns it unused.

- Swaps it for a $40 keyboard: credit $25, pays $15.
- Swaps it for a $20 mousepad: credit is capped at $20; the other $5 is forfeited.

**Decided (by the store):**

- Change of mind is allowed for **3 days** after purchase (bought Monday → last day Thursday). After that there is no exchange; the customer buys the new item.
- The item must be like new: nothing missing, no damage, and the **packaging not torn or damaged**. Otherwise the exchange is refused.
- A **$2 exchange fee** applies. The credit = the item's price − $2, and the fee is saved on the return. Example: return a $25 mouse for a $40 keyboard → credit $23, the customer pays $17.
- It's an exchange only, never cash back. A cheaper new item forfeits the difference.
- The 3 days and the $2 are settings, so the store can change them later.

## Business day and reports — owner: Koemseng

Reports group sales by **business day**, not by the clock: a delivery order placed after 19:30 counts for the next day, because the couriers have already left.

- Each order stores its `business_date` when it is created. Reports always group by it, never by `created_at`.
- Walk-ins always use the calendar day.
- The cutoff time is a setting (`business_day_cutoff`, 19:30).

Example: a website order at 20:15 on Dec 10 counts for Dec 11. A walk-in at 20:15 on Dec 10 counts for Dec 10.

**Reports (admins only):**

| Report | Shows |
| --- | --- |
| Sales and profit | Today, this month, this year |
| By payment method | Cash, ABA |
| By delivery method | Orders, fees charged, courier cost |
| By staff | Sales credited to each staff member |
| Top customers | Ranked by phone number |

- Profit = sales − cost, where cost = quantity × the unit cost saved on each order line.
- Return credits (`credit_amount`) are subtracted from sales.
- The employee sees only their own sales totals, never profit or cost.

**Decided:**

- Only `completed` orders count as sales.
- A walk-in is completed when the customer has paid and shown the payment; the employee clicks **Complete**.
- A delivery order is completed when the employee hands the items to the courier and clicks **Complete**; a pickup order, when the customer collects it.
- Delivery profit (fee charged − courier cost) is included in the profit figure.

## Staff, roles and settings — owner: Koemseng

Staff accounts and store-wide settings are managed by admins in the admin app.

**Staff** (`staff`): full name, username, password (stored only as a hash), role (`admin` or `employee`), active flag.

- Staff are deactivated, never deleted, so their sales history stays.
- Any staff member can appear on an order, because admins sell too.
- Login is a server session with a secure cookie (decided in phase 2).

**Password reset (decided):** staff can't reset their own password. An admin sets a temporary password and hands it over; at the next login the staff member must choose a new one (`must_change_password`) before using the app. Only the staff member then knows their password, so the order history stays trustworthy. Demo rule: a password has at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol; this applies to the temporary and the new password, and the new one can't be the temporary one. Security is reviewed again before the real store runs on the system.

**Telegram alerts (decided):** one bot posts to one admin group (Sothcheat and his sister): discount requests, discount notices, reservation release requests and manual stock changes. The bot token and group chat id live in the server's environment config (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` in `.env`). No personal account linking in v1.

**Settings** (`settings`, one key per row, with who changed it and when):

| Key | Today's value | Used for |
| --- | --- | --- |
| `exchange_rate` | 4100 | KHR per USD on new orders and payments |
| `reservation_minutes` | 30 | How long a website order holds stock |
| `acknowledged_hold_until` | 19:30 | Hold end after staff acknowledge |
| `business_day_cutoff` | 19:30 | When delivery orders roll to the next day |
| `courier_return_days` | 7 | Days after hand-off a parcel can still be recorded as returned by courier |
| `change_of_mind_days` | 3 | Days after purchase a like-new item can be exchanged |
| `exchange_fee` | 2.00 | USD fee charged on a change-of-mind exchange |

**Audit log** (`order_events`): every change to an order (created, acknowledged, item added, discount applied, cancelled, released…) is saved with who, when and the before/after values.

## Glossary

| Term | Meaning |
| --- | --- |
| Variant | One item we sell: a combination of a product's options (Smallwolf Mouse / Black). Has its own price and stock. |
| On hand | Units physically in the store. |
| Available | On hand minus active reservations. What we may sell. |
| Reservation | A hold on stock for a website order, with an expiry time. |
| Movement | One row in the stock ledger: a + or − change with a reason. |
| Landed cost | Unit cost plus that unit's share of the batch delivery cost. |
| Average cost | Weighted average landed cost of the units we hold (admin only). |
| Provisional cost | Cost on a sale made before its stock arrival was costed; recalculated later. |
| Snapshot | A copy of name, price or cost saved on the order line at sale time. |
| Business day | The day a sale counts for in reports (delivery orders after 19:30 move to the next day). |
| Exchange credit | Value of a returned unit used to pay for a new order. |
| Archive | Hide a product or variant from sale without deleting its history. |
| Order code | The human-readable order number shown to customers and used for lookups. |

## Schema changes not yet in the database

`docs/database/solid-tech-store.dbml` is the **target schema**: it follows this guide. The V1 migration (`V1__initial_schema.sql`) was written before these rules were decided, so the database is behind the DBML. The story that first uses a table migrates it to the DBML's shape, as a migration for both databases, and its issue lists the change. Until then, don't write code against a V1 column, status or method that the DBML no longer has.

| Change from V1 | Ships with |
| --- | --- |
| `categories`: add `is_active` (archive) | CAT-1 #41 |
| `products`: CHECKs (`warranty_days`, `flat_delivery_fee` not negative) | CAT-2 #42 |
| `product_variants`: remove `sku` and `barcode`; `avg_cost` to 4 decimals; CHECKs (price, average cost and `stock_on_hand` never below zero) | CAT-3 #43 |
| `product_images`: `url` becomes `storage_key` (where the file is stored, never a full URL) | CAT-4 #44 |
| `bundles` / `bundle_items`: remove the fixed `bundle_price`; add a per-unit `discount_amount`; `image_url` becomes `image_key`; CHECKs | CAT-9 #49 |
| `stock_movements`: CHECKs (never a zero change, `stock_after` not negative, a note for `count_correction`, `damaged`, `gift`) | INV-1 #57 |
| `stock_reservations`: add `order_item_id` (the line it holds); CHECK quantity > 0; index for the expiry job | INV-3 #59 |
| `stock_reservations`: add `release_decided_by` and `release_reason`; remove `release_requested_by` and `release_requested_at` | INV-7 #63 |
| `order_status`: remove `out_for_delivery` and `packed`. `orders`: add `idempotency_key` (unique); CHECKs; indexes `(status, business_date)` and `(status, created_at)`. `order_items`: `unit_cost` to 4 decimals; CHECKs. `order_bundles`: CHECKs. `order_events`: index `(order_id, created_at)` | ORD-1 #64 |
| `orders`: add `pay_on_delivery` | ORD-3 #66 |
| `cancel_reason` covers "released for a walk-in" as well as "returned by courier" | ORD-5 #68 |
| `order_deliveries`: add `expected_delivered_at` (nullable; staff-entered for pickup); `address` nullable (pickup); CHECKs | ORD-6 #69 |
| `delivery_status`: keep `waiting`, `handed_to_courier`, `delivered`, `returned`; remove `failed`. `order_deliveries`: add `delivered_source` (`auto`, `courier_cost`, `staff`), required once delivered; index for the hourly job | ORD-8 #71 |
| Setting `courier_return_days` = 7 | ORD-9 #72 |
| `orders`: keep `discount_total`; add `discount_percent` (nullable), `discount_reason`, `discount_decided_by` (an admin, FK to `staff`), with a CHECK that a discount has both. `order_items`: keep `discount_amount` (bundle lines only); remove `discount_reason` and `discount_approved_by`. No discount-requests table | ORD-10 #73 |
| `payment_method`: keep `cash`, `aba`, `exchange_credit`; remove `acleda`, `wing`, `khqr`, `other`, `warranty_credit`. `payments`: CHECKs | PAY-1 #76 |
| `stock_receipt_items`: costs to 4 decimals; CHECKs | RCV-2 #79 |
| `warranty_claims` becomes `returns`: types `defect` and `change_of_mind`, `unit_condition`, `quantity`, `reason`, `exchange_fee`, `credit_amount`; `stock_movements.warranty_claim_id` becomes `return_id` | RET-1 #81 |
| Settings `change_of_mind_days` = 3 and `exchange_fee` = 2.00 | RET-3 #83 |
| `staff`: add `must_change_password` (boolean, default false) | SET-1 #89 |
| `delivery_methods`: add `transit_days`, `same_day_cutoff` (`HH:MM` text) and `allows_pay_on_delivery`; no J&T (`JNT` removed, province is VET only); CHECKs | SET-3 #91 |

- Keys stay `bigint` identity, as in V1.
- A story that migrates a table also adds that table's CHECK constraints from the DBML, with the names written there.
- The Telegram bot token and admin group chat id go in environment config, not the database.

## Not in v1

Ideas for later. Don't build them unless an issue asks for it.

- Read order messages from Telegram and create orders automatically, for reports.
- Use the ABA PayWay bot's payment notices in the Telegram group to mark walk-in orders completed automatically.
- Telegram alerts (manual stock changes, discount requests and notices, release requests) are PLT-7 (#40), ORD-10 (#73) and INV-7 (#63): Should for the demo, after the admin-app version works. Both carry the `store-must` label: they must be built before the real store runs on the system.
