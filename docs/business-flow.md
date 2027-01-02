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
| Admin app | Admins and the employee | Products, stock, POS for walk-in sales, orders, China orders and batches, returns, reports |
| API + database | Both apps | Holds every rule: stock, prices, money, who may see what |

**People and what they can do:**

| Role | Who | Can | Can't |
| --- | --- | --- | --- |
| Admin | Sothcheat and his sister | Everything: products, cost and sale price, product links, CNY top-ups, China orders and batches, stock, orders, discount approval, staff, profit reports. Admins also sell. | — |
| Employee | 1 account today | Chat with customers, handle orders, POS sales, pack orders, receive batches (boxes, sizes and quantities, never prices), see which products are on the way, correct counts with a reason, see own sales totals | See cost or profit anywhere |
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

Every product has **at least one option** from the start (for example `Color: Black`), so adding another color, size or length later never means splitting stock. When a product has only one active variant, the storefront hides the option picker; staff screens still show the variant's name.

When an admin adds another option to a product that already has stock (for example `Length` on top of `Color`), they pick which value of the new option holds the current stock. Those existing variants keep their id, stock, price and average cost, and the other new variants start at 0 stock with the source variant's price and average cost. An option or value whose variants have stock can't be removed, and neither can a product's last option.

**Worked example:** a USB-C cable with Color (Black, White) × Length (1m, 2m) gives 4 variants. The 1m and 2m can have different prices. Black and White usually share a price, but each has its own stock.

**Product groups** (`product_groups`) link products that are tiers of the same item. "Smallwolf Mouse" and "Smallwolf Mouse Pro" are two products in one group, so the storefront can say "Also available: Pro". Curved versions of a product are separate products too.

**Photos:** each product has a photo pool (`product_images`). Upload a photo once, then link it to variants in order (`variant_images`). Colors usually get their own photos; lengths reuse their color's photos.

- **What can be uploaded:** JPEG, PNG and WebP, up to 10 photos per product. Only admins add, remove and choose photos.
- **Every photo is a square.** The admin app crops it (centred, adjustable until it is saved) and makes two sizes, 1600px and 640px, never larger than the original. It removes location data and fills see-through areas with white. Each of the two files can be up to 5 MB; the limit is checked after shrinking, so a large phone photo still works.
- **Order:** oldest first.
- **The thumbnail** is the photo shown in listings. A product's first photo becomes it by itself, and an admin can pick another. When the thumbnail is removed, the oldest photo left takes over; with no photos left, listings show the box outline.
- **Nothing changes until the product is saved.** Removing a photo deletes it and its files for good on Save.

**Categories:**

- **One level of nesting.** A main category can hold sub-categories (Gaming mice under Mice); a sub-category can't hold its own. A main category that has sub-categories can't be moved inside another one.
- **The slug never changes.** A category gets a unique slug from its name when it is created (`gaming-mice`, then `gaming-mice-2` for a second one). Renaming keeps the slug, so links shared in Telegram and search results keep working.
- **Only a category with nothing on sale can be archived.** While a product on sale (`products.is_active = true`, in stock or not) is in the category or one of its sub-categories, Archive is refused; the admin moves those products to another category or archives them first. A product can't be added to or moved into an archived category, or unarchived while its category is archived.
- **Archiving a main category archives its sub-categories too. Unarchiving brings back only the main category:** the admin unarchives the sub-categories they still need, one by one. A sub-category can't be unarchived while its main category is archived.
- **The storefront shows only categories with something on sale.** A sub-category shows when a product on sale is in it; a main category shows when a product on sale is in it or one of its sub-categories shows. Out-of-stock products count (they show as out of stock). Archived categories never show. Admin screens show every category.
- **Admins manage categories.** Only an admin adds, renames, nests, archives and unarchives them; every staff member can read the list.

**Worked example:** Mice holds Gaming mice and Wireless mice. Wireless mice has 3 products on sale, so Mice and Wireless mice show on the website, and Gaming mice (empty) doesn't. The admin can't archive Mice until those 3 products move. Once they do, archiving Mice archives all three categories. Unarchiving Mice brings back Mice alone.

**Best sellers and the home highlight** (the storefront's home page; admins set both in the product form):

- **Best sellers come from sales.** The units sold in `completed` orders over the last 30 days (by `business_date`), highest first, at most 12. A product that is archived or has nothing available is skipped. Until there are sales, only pinned products show.
- **An admin can change the list.** **Pin** keeps a product in Best sellers whatever it sells; **Hide** keeps it out even when it sells well. Pinned products come first, the most recently pinned first, and the ranking fills the rest. A pinned product is still skipped while it is archived or has nothing available. Unpin or unhide hands the product back to the ranking.
- **The home page shows one row of best sellers;** "See all" shows the whole list.
- **The home highlight sells one product at a time.** An admin sets it in that product's form: the variant the button opens, a headline (10 words at most), a "what's new" line, and an optional wide photo (JPEG, PNG or WebP, at least 1,600px wide, not cropped square). Without a wide photo, the home page uses the product's thumbnail. Setting it on another product replaces the current one, after a confirm. An admin can also remove it; the home page then starts with Best sellers.
- **The highlight never sells what isn't there.** When its variant has nothing available, the price line says "Out of stock" and the category button leads instead. When its product is archived, the highlight doesn't show.
- **Only admins** pin, hide and set the highlight. Everyone sees the result on the storefront.

**Worked example:** last month the Aula F75 sold 40 and a USB-C cable 35. Both are best sellers. The admin pins the new Smallwolf Mouse, which hasn't sold yet, so it shows first, and hides a cable that sells only as a free gift. Then the admin sets the Aula F75 as the highlight: Ice Blue, "One keyboard for your laptop, tablet and phone.", "Now in Ice Blue", with a wide photo of it beside a laptop.

**Rules:**

- **Archive, never delete.** Archived products and variants (`is_active = false`) disappear from the storefront and POS but stay in orders and reports. The admin screen has Archive / Unarchive, no Delete. Admins can still find archived products and variants by searching the Products page: they come after the active ones, dimmed and marked Archived. Admins also see archived variants in the stock list, in their own section after the active ones. The employee's search and stock list, the POS and receiving show only active ones.
- No SKU or barcode: we're a small store, and labelling every item isn't worth the work. The POS and admin find an item by searching its product name and variant (for example "smallwolf black").
- `avg_cost` on the variant is admin-only. The catalog API never sends cost to the storefront or to the employee.
- Stock (`stock_on_hand`) is never typed in on a catalog screen. It only changes through stock movements (next sections).
- A product has at most 10 options, 50 values per option and 100 variants in total. Admins name the options and values themselves.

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
| `received` | A box from a batch is received | + | box line |
| `sale` | An order is confirmed, or a walk-in sale completes | − | order line |
| `sale_cancelled` | A cancelled order's goods come back, including a parcel returned mid-delivery | + | order line |
| `return_restock` | A change-of-mind return that is complete and undamaged | + | return |
| `warranty_replacement` | A new unit is given for a defective one | − | return |
| `damaged` | A unit is found broken in the store | − | note required |
| `gift` | A giveaway outside any order | − | note required |
| `count_correction` | A physical count differs from the system | + or − | note required |

**Rules:**

- The movement row and the new `stock_on_hand` are saved in the same database transaction. They can never disagree.
- Stock can never go below zero (see Reservations and overselling).
- Movements are never edited or deleted. A mistake is fixed with a new movement.
- The employee may record a count correction with a reason, on active variants. Only an admin records `damaged` and `gift`, or changes the stock of an archived variant. Admins are notified of every manual change (`damaged`, `gift`, `count_correction`).
- **A manual change is checked against the number the person saw.** If the stock on hand changed while they were counting or typing, nothing is saved: they see the new number and check again.
- **A count correction or a damaged unit may cut into reserved units**, down to 0 on hand, because it records what is really on the shelf; the screen warns first. A gift is a choice, so it can only use available units.
- **What to count:** everything on the shelf, reserved units included. Items set aside for a paid order aren't counted: their stock already left at `confirmed`.
- **A damaged unit is a full loss.** It can't be sold, and the store in China doesn't replace it.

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
4. If nobody acts before the hold ends, the reservation and the order become `expired`, and the stock is available again. An order with a recorded payment is the exception (see the rules).

**Rules:**

- **One phone number can hold only so much.** All the `pending` website orders of one phone number together can hold at most **3 units of one variant** and **10 units in total**. Units inside a bundle count too. A checkout that goes over either limit is refused and nothing is reserved; the cart stays as it is, and the customer is told the limits and offered a button to message us on Telegram. Orders that staff have acknowledged no longer count, and neither do expired ones. Orders that staff enter have no limit.
- **Staff can cancel a fake order at once.** Cancelling a `pending` order releases its reservations, so the stock is available again without waiting for the hold to end.
- **An order with a payment doesn't expire.** Once a payment is recorded, even part of the total, the order's items stay held until staff confirm the order, or cancel it and refund the customer.
- **A payment after the hold has ended is refused,** because the items may already be promised to someone else. Staff reactivate the order first, which checks the stock, then record the payment.
- **Online reservations win over walk-ins.** If the last unit is reserved, the POS can't sell it.
- The employee can **ask to release** a reservation for a walk-in customer, the same way as a discount: they tap **Ask to release**, the bot posts the order code and item to the admin group, an admin replies in the chat, and the employee releases it, picking the admin who decided and a reason. The reservation becomes `released`.
- A release works only on a `pending` or `acknowledged` order with no payment recorded. The bot's message shows the order's status and how long its hold has left, so the admin can judge.
- The released item is taken off the website order, and its total and delivery fee are recalculated; if the item is part of a bundle, the whole bundle comes off. An order left with nothing becomes `cancelled` (reason: released for a walk-in). The release dialog reminds staff to tell the customer in Telegram, with a line to copy that gives the new total. When the customer pays, Confirm works, because the order holds only what is reserved for it (the one exception is the next rule). If they still want an item that came off, staff enter it as a new Telegram order.
- **A reserved unit shows which order holds it.** The variant's own stock page lists the order code of each active reservation, and the code opens that order.
- **If a reserved unit breaks or is missing**, the reservations stay as they are and the first customer to pay gets what is left. Confirming an order the shelf can't fill is refused (not enough stock); staff message that customer, then cancel the order or change the item. Example: two orders each hold 1 mouse, 2 are on hand and 1 breaks. The first to pay gets the mouse; the second can't be confirmed.
- An expired order can be **reactivated** if the stock is still available. That creates a new reservation. Reactivation is all-or-nothing: if any item is out of stock or was archived since, it's refused, and staff enter a new Telegram order for what's left once the customer pays.
- A reactivated order keeps the prices, bundle discounts and delivery fee the customer was shown. The exception: when the order is more than 2 days old (48 hours after checkout) and the price of any item has changed since, up or down, it's refused, and staff enter a new order at today's prices.
- **No overselling, enforced by the database.** Taking stock is one atomic step that only succeeds if enough is available (or the variant row is locked while checking). If two checkouts race for the last unit, one succeeds and the other gets "out of stock".

**Example:** 1 black mouse left. Customer A checks out at 14:00, so it is reserved until 14:30. A walk-in at 14:10 wants it; the POS shows 0 available. The employee requests a release; the admin declines because A has already messaged. A pays at 14:20, and the reservation becomes a sale.

**Decided:**

- Acknowledging extends the hold to 19:30 only when it happens before 19:30. After 19:30 there is no extension; the normal 30-minute hold applies.
- A customer who pays within the hold goes straight to `confirmed`, at any hour. Most customers shop at night.
- The limits per phone number keep one person from easily holding all the stock. Phone numbers aren't checked, so someone who types a new number each time can still get past them; staff cancel those orders. Before the real store opens, a looser limit per internet address (IP) is added, once the hosting is known. If fake orders still keep coming, the hold will start when staff acknowledge, not at checkout.
- If nobody replies in time (say a 1:00 order while we sleep), the order expires. When the customer messages again with the order code, staff click **Reactivate**, which reserves the stock again if it's still available.

## Website orders and the Telegram handoff — owners: Sothcheat (checkout), Sophorn (cart)

The website never takes payment. It saves the order, then hands the customer to Telegram to finish.

1. The customer browses and builds a cart. The cart lives in the browser (localStorage); prices shown always come from the server.
2. At checkout they enter a phone number (required), name and Telegram username (optional), and choose pickup or a delivery method with an address.
3. The server re-checks every price, the stock and the limits per phone number (see Reservations and overselling), calculates the totals, creates the order (`channel = website`, `status = pending`), reserves the stock and returns an **order code**.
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
    pending --> cancelled: cancel
    acknowledged --> cancelled: cancel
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
| `expired` | The hold ran out with no staff action and no payment recorded |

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
- **Currency:** each payment stores the amount in the currency paid, the exchange rate used and the USD value. The rate is a setting (usually 4100 KHR per USD). Each order saves the rate at the time it was made, and its payments use that saved rate, so a customer who pays the riel we quoted has paid in full even when the setting changed in between. Example: $15.05 quoted at 4100 is 61,800 riel, and stays 61,800 riel when the setting becomes 4050.
- **Refunds** are a payment row with `type = refund` and a positive amount.
- **Pay on delivery** is allowed only for Grab methods. The customer scans our KHQR when the driver arrives; the driver never handles cash.

**Example:** total $15.00. The customer pays 41,000 KHR in cash (= $10.00 at 4100) and $5.00 by ABA, so the order is paid.

**Decided:** the system suggests the KHR amount rounded **up** to the nearest 100 riel. Staff can change it to what the customer actually paid, because it sometimes depends on the situation.

**Decided (recording a payment):**

- Any staff member records a payment on a `pending`, `acknowledged` or `confirmed` order. It never changes the order's own status: confirming is a separate step.
- Riel become dollars at the order's rate, rounded to the nearest cent. Example: 61,700 riel at 4100 is $15.05.
- More than what is left is refused; the only extra allowed is the suggested riel's rounding up. For cash, staff record what they keep, not the note the customer hands over.
- Less than what is left is a part payment, and the rest stays owed, even a few cents. Example: $15.05 paid with 61,500 riel leaves $0.05.
- **Confirm needs full payment, or pay on delivery agreed.** A part payment keeps the items held, but the order can't be confirmed yet.
- **Complete is refused while money is left to pay,** and the message says how much. For Grab pay on delivery, staff record the payment when it arrives, then complete the order.
- The system can't check ABA. Before recording an ABA payment, staff check that the money is in the account, not only the customer's screenshot.
- A recorded payment is never edited or deleted. A mistake is corrected with a refund.
- A cancelled order shows its payments but not an amount left to pay. An expired order still shows it, because it can be reactivated.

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

Everything we sell is bought in China on **Pinduoduo, Taobao or 1688**. There are no suppliers to keep: a product keeps the links we buy it from.

1. An admin buys CNY with USD (a **top-up**) into Alipay, then spends that balance over several orders.
2. Each **China order** comes from one store and is priced in CNY. The store ships it inside China to the **forwarder** (LODA or CTT today) and gives a **China tracking number** (rarely two, when it ships separate packages).
3. The forwarder waits for our other orders and combines them into one **batch** (sometimes just one order), then ships it to Phnom Penh. It charges **one fee for the whole batch**, always in USD.
4. The employee receives the boxes (or bags), counts what is inside and measures them. Stock goes up then.
5. An admin enters the batch fee. The system splits it over the boxes and works out each unit's landed cost and the new average cost.

Only admins see top-ups, China orders, links, prices and fees. The employee sees the batch code, the forwarder's name and the boxes they record.

### 1. Product links (admin)

A product has one or more links (`product_links`): the platform and the URL, and a variant when the link is for one variant only (rare). Any website is accepted (the platforms use several domains). The same URL can't be added twice to one product, whatever the platform or variant. We don't keep store names, because they are in Chinese. When we switch stores (out of stock, price up), the admin adds the new link and marks the old one not current with a required reason; the date, the person who replaced it and the reason are kept as history, never deleted. **Make current again** switches a replaced link back to current and clears its replaced date, person and reason.

### 2. Top-ups and the average rate (admin)

A top-up (`cny_topups`) records the USD exchanged and the CNY received. The CNY balance and its USD value work like stock and average cost:

- **CNY balance** = all top-ups − all China orders that aren't cancelled (in CNY).
- **USD value of the balance** = the same, in USD. Each order's USD value is its CNY total ÷ its own rate, rounded to the cent.
- **Average rate** = CNY balance ÷ USD value.

A new China order saves the average rate at that moment (`cny_per_usd`) and keeps it; later top-ups never change it.

**Example:** top-up $500 at 6.56 = ¥3,280. Orders spend ¥3,000, leaving ¥280 worth $42.68. Top-up $300 at 6.90 = ¥2,070. The balance is now ¥2,350, worth $342.68, so the average rate is 2,350 ÷ 342.68 = 6.857710. The next order of ¥1,000 costs $145.82.

The balance is store money only. If an admin spends Alipay money on something else, they keep track of it themselves; the system doesn't.

### 3. China orders (admin)

When an admin places an order on a platform, they enter it (`china_orders`, `china_order_items`): the platform, the platform's order number, the date, and each line's variant, quantity and CNY unit price (optionally the link it was bought from). China shipping is optional: most stores include it in the price. When the store ships, the admin adds the China tracking number.

An order can't cost more than the CNY balance, because she always tops up before ordering. If the balance is too low, the order isn't saved: the screen shows the balance and offers **Add top-up**, and once the top-up is recorded the order saves at the new average rate. The order form shows the current balance and, next to Save, the order's total, so the admin can check it against the platform before saving.

The platform's **order number** is required and copied from the order page (for example `261206-520733376911082`); the same number can't be entered twice for one platform, unless the earlier order was cancelled. When the store ships, the admin copies the **China tracking number** and the courier shown with it (for example ZTO Express: `79166443178815`; stores use different couriers). Rarely there are two (separate packages), and both are kept.

From the moment it's entered until the admin closes it, the order's variants show **On the way** (see below). An order cancelled and refunded on the platform becomes `cancelled`, and its CNY is back in the balance.

### 4. Forwarders and batches (admin)

Forwarders (`forwarders`) are a list admins can add to. Each one says how it charges: **LODA by weight** (small orders) and **CTT by volume** (big orders, such as 50 monitor arms).

When the forwarder combines orders, the admin creates the batch (`batches`):

- **Our batch code** `B-YYMMDD-NN` (numbering restarts daily), which everyone uses. The forwarder's own tracking code is kept as text, in whatever format it gives.
- The forwarder, and how this batch is charged: weight or volume, pre-filled from the forwarder, which the admin can change.
- The China orders in it (`batch_parcels`). Each parcel can have its weight from the forwarder app, if the app shows it. The batch's total weight is optional too.
- The date it was sent. When it leaves, the admin marks it `sent`, and the employee can receive it. The date can't be in the future, and the admin can correct it until the first box arrives. A batch with no China orders in it can be sent too (for a box that arrives after its batch was costed); the screen warns first.

An order is rarely split across two batches. When it is, it is a parcel in each batch.

### 5. Receiving the boxes (employee)

The employee opens a `sent` or `receiving` batch and records each box or bag (`batch_boxes`, `batch_box_items`); every parcel arrives in one:

- **What's inside:** each variant and how many, once per variant. This is what counts as received.
- **The China tracking number**, if the label can be seen. It's optional: when the forwarder's label covers it, skip it. The admin matches the box to its China order when costing. Rarely a forwarder repacks two orders into one box; then the admin matches each line to its order.
- **The size** (length × width × height in cm), for a batch charged by volume. For a weight batch the weights come from the forwarder app, so there's nothing to measure.

Saving a box adds a `received` movement for each line: stock goes up right away and can be sold the same day. Each line captures the current stock and average cost (`stock_before`, `avg_cost_before`). The batch becomes `receiving`, and the day of its first box is its arrival date. Boxes of one batch may come on different days, and one delivery may bring more than one batch: each box goes into its own batch.

### 6. Costing the batch (admin)

When all the boxes are in and the fee is known, the admin costs the batch:

1. Enter the fee (USD). Match any box line that has no China order yet. A parcel that didn't come is taken out of the batch; its order stays `ordered`.
2. The system **suggests each parcel's share** of the fee:
   - weight batch: fee × parcel weight ÷ total parcel weight;
   - volume batch: fee × the parcel's box volume ÷ total box volume;
   - if any parcel is missing its weight, a box its size, or a box holds two orders, there is no suggestion and the admin types the shares.
3. Each line gets its share of its parcel's fee, plus the order's China shipping (CNY ÷ rate; for a split order, in the first of its batches to be costed). A parcel with one product gives it the whole amount. A parcel with several products has no rule: the admin types each line's share, and they must add up to the parcel's amount.

   The admin can change any share. The parcel shares must add up exactly to the fee: a $5.00 batch with parcels of 2.0 kg and 0.5 kg gets $4.00 + $1.00.
4. Confirm. Each line gets its cost, the variants get their new average cost, sales made before costing are recalculated, the batch becomes `costed`, and its China orders become `arrived`. If an order still has boxes coming in another batch, the admin leaves it `ordered`.

**Unit cost** = the China order line's CNY price ÷ that order's rate (`cny_per_usd`)

**Landed unit cost** = unit cost + (the line's shipping share ÷ quantity)

**New average cost** (the variant's `avg_cost`) = (stock_before × avg_cost_before + quantity × landed unit cost) ÷ (stock_before + quantity)

A batch often brings one variant in several boxes (50 monitor arms don't fit in one). Its lines are costed one after another in the order they were received, and every line after the first uses the average the line before it produced instead of its saved `avg_cost_before`. Example: 5 arms on hand at $21.00, two boxes of 5 at a landed $22.25. Box 1: (5 × $21.00 + 5 × $22.25) ÷ 10 = $21.625. Box 2 (saved with stock_before 10): (10 × $21.625 + 5 × $22.25) ÷ 15 = $21.8333, the same as one box of 10.

**Worked example:** batch B-261213-01 at CTT (volume), fee $30.00, both orders at a rate of 6.50.

| China order | Received | CNY price | Unit cost | Box | Volume | Fee share | Landed unit cost |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | 10 monitor arms | ¥130.00 | $20.00 | 60 × 40 × 30 cm | 72,000 cm³ | $22.50 | $20.00 + $22.50 ÷ 10 = $22.25 |
| B | 20 mice | ¥39.00 | $6.00 | 40 × 30 × 20 cm | 24,000 cm³ | $7.50 | $6.00 + $7.50 ÷ 20 = $6.375 |

- A's share = $30.00 × 72,000 ÷ 96,000 = $22.50; B's share = $30.00 × 24,000 ÷ 96,000 = $7.50.
- 5 monitor arms were on hand at an average of $21.00. New average = (5 × $21.00 + 10 × $22.25) ÷ 15 = $21.8333.
- At LODA (weight), parcels of 2.0 kg and 0.5 kg with a $10.00 fee get $8.00 and $2.00.

**Numbers and rounding:**

| What | Kept to | Why |
| --- | --- | --- |
| Money that was paid: fees, top-ups, prices (USD and CNY), fee and line shares | 2 decimals (cents, fen) | It is real money; shares must add back to the cent |
| CNY rates (`cny_per_usd`) | 6 decimals | A rate rounded to 4 decimals is off by up to $0.01 per $1,000. (The KHR rate, `exchange_rate`, is a different rate and keeps its 2 decimals) |
| Unit cost, landed unit cost, average cost | 4 decimals | So the average doesn't drift over many arrivals; shown rounded to cents |
| Weight | 3 decimals (kg, so grams) | Forwarder apps show grams |
| Box sides | 1 decimal (cm) | A tape measure |

Each result is rounded once, half up, at the end of its calculation, never in between. When shares don't divide to the cent, each is rounded down and the leftover cents go, one each, to the shares that lost the most to rounding (on a tie, the one listed first): $5.00 over 3 equal parcels is $1.67 + $1.67 + $1.66.

**Provisional costs:** a sale made between receiving and costing uses the old average, and its line is marked `cost_is_provisional`. Once the batch is costed, those lines' costs are recalculated so profit is right.

**Rules:**

- The employee never sees cost: no price, fee, rate, China order, link or top-up, on any screen or in any API response.
- Costing shows, per China order, how many of each variant were ordered and received. For a missing unit, the admin claims it from the store using the China tracking number (see [Open questions](#open-questions)).
- Each batch records who costed it and when; each box records who received it and when.
- **A split order** (rare) is a parcel in each batch, and each batch has its own cost: what arrived in it. Its order stays `ordered` until the admin closes it at the last costing.
- **Late boxes:** a box that comes after its batch is costed goes into a new batch with a $0.00 fee. When costing it, the admin links the box to its China order, even though that order is already `arrived`; the system offers only the `arrived` orders that are still missing units. The units cost that order's price ÷ its rate. Its China shipping isn't counted again, and the order stays `arrived`.

  **Example:** 20 mice were ordered at ¥39.00, at a rate of 6.50. 15 came and were costed, and the order was closed. The last 5 come two weeks later: the admin links them to the same order, they cost $6.00 each, and the order shows 20 of 20 received.
- **Sent by mistake:** a product that isn't on the China order is still received, and the admin types its unit cost.
- **Corrections:** a top-up can be edited until a China order is saved after it. Cancelled orders don't count: if every order after a top-up is cancelled, the top-up can be edited again. A China order's lines can be edited until it is in a costed batch. After that, nothing changes.
- **An order's total can't go up after a newer top-up.** The extra CNY would come from the new top-up but be priced at the order's old rate. Once a top-up is saved after the order, an edit that raises its total (lines + China shipping) is refused; everything else can still be corrected, and the total can go down. If the total really must go up, the admin cancels the order and enters it again with the same order number, at the current average rate. An order in a batch is taken out of the batch first.

  **Example:** an order of 20 mice at ¥30 (¥600) should have been 30 mice (¥900). Before the next top-up, the admin just edits it. After it, they cancel the order (¥600 goes back to the balance) and enter it again for ¥900.
- **The same when the balance's rate has changed.** Cancelling or lowering an *older* order puts CNY back at that order's rate, which can move the balance away from a newer order's rate. That newer order's total then can't go up either, and the fix is the same: cancel it and enter it again. The total is locked when the CNY balance ÷ the order's rate differs from the balance's USD value by more than $0.10 (cent rounding alone can cause a few cents). Cancelling an older order at the same rate locks nothing. A total lowered while it is locked can't be raised back.

  **Example:** top-up $500 = ¥3,600, then order A for ¥3,000. Top-up $500 = ¥3,400, then order B for ¥600, at 6.857182. The admin cancels A: the balance is ¥6,400, worth $912.50. At B's rate it would be worth $933.33, so B's total can't go up. To make it ¥900, they cancel B and enter it again, at 7.000000.
- **Known limit:** if the same variant is in two *different* batches that are both received before either is costed, the second one's average can be slightly off. This rarely happens (one order usually restocks everything a product needs), so the system doesn't fix it; it only warns the admin to cost the older batch first.

**Decided:** provisional sales are recalculated with the **new average cost**. With average costing, old and new stock are mixed, so nobody knows which unit was sold.

### On the way

A variant is **on the way** while it is on a China order that is still `ordered`: from the moment the order is entered (even if it is still in China) until the admin closes it when costing. The rest of a split order stays on the way.

A variant is **low on stock** when its available stock is at or below the product's `low_stock_threshold`, or the setting `low_stock_threshold` when the product has none. Admins set both: the setting on the Settings screen, and the product's number in the product form, picked from quick choices (Store default, 5, 10) or typed with Other (a whole number, 0 or more). Store default saves no number on the product, so the product follows the setting when it changes. For example, a mouse that sells fast is low at 10, and a cable that sells slowly at 5.

On the Products page, a product shows **Low stock** when any of its variants on sale is low, and **Out of stock** when all of them have 0 available. A mouse with Black at 2 and White at 40 shows Low stock, even though 42 are on hand.

**Staff** (POS and stock list) see the tag only when it matters, and never a quantity, a date or the order's status:

| Variant | On a China order? | Staff see |
| --- | --- | --- |
| Above the low-stock number | any | nothing extra |
| Low or out of stock | no | Low stock / Out of stock |
| Low or out of stock | yes | Low stock / Out of stock + **On the way** |

**Admins** see, in the stock screen, the quantity still to come (ordered − received) and the order date for every variant on an open China order. The storefront never shows it, because arrival dates are unreliable.

### Batch report (admin)

Per batch: forwarder, fee, the CNY and USD cost of what arrived in it (a split order counts in each batch only what came in it), and days from sent to arrived. Per forwarder: total fees and average days.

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

- Each order stores its `business_date` when it is created. Reports always group by it, never by `created_at`. An order that is reactivated counts for the day it is reactivated, with the same 19:30 rule for deliveries.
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
- **There is always at least one active admin (decided).** The last active admin can't be deactivated or changed to an employee; make someone else an admin first. Otherwise nobody could sign in to manage staff again.

**Password reset (decided):** staff can't reset their own password. A new account starts with a temporary password, and on a reset an admin sets a temporary password and hands it over; at the next login the staff member must choose a new one (`must_change_password`) before using the app. Only the staff member then knows their password, so the order history stays trustworthy. Demo rule: a password has at least 8 characters with an uppercase letter, a lowercase letter, a number and a symbol; this applies to the temporary and the new password, and the new one can't be the temporary one. Security is reviewed again before the real store runs on the system.

**Telegram alerts (decided):** one bot posts to one admin group (Sothcheat and his sister): discount requests, discount notices, reservation release requests and manual stock changes. The bot token and group chat id live in the server's environment config (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_ADMIN_CHAT_ID` in `.env`). No personal account linking in v1.

**Settings** (`settings`, one key per row, with who changed it and when):

| Key | Today's value | Used for |
| --- | --- | --- |
| `exchange_rate` | 4100 | KHR per USD on new orders; an order's payments use the rate saved on the order |
| `reservation_minutes` | 30 | How long a website order holds stock |
| `acknowledged_hold_until` | 19:30 | Hold end after staff acknowledge |
| `business_day_cutoff` | 19:30 | When delivery orders roll to the next day |
| `courier_return_days` | 7 | Days after hand-off a parcel can still be recorded as returned by courier |
| `change_of_mind_days` | 3 | Days after purchase a like-new item can be exchanged |
| `exchange_fee` | 2.00 | USD fee charged on a change-of-mind exchange |
| `low_stock_threshold` | 3 | Available stock at or below this is "low", unless the product sets its own number |

**Exchange rate limits (decided):** `exchange_rate` must be a whole number from 3,500 to 4,500; anything else is refused, with no way to confirm past it. The riel has stayed inside these limits every month since 1998, and new orders use the rate at once, so a typing mistake must not be saved. Example: `41` typed for `4100` would ask 410 riel for a $10 sale. If the riel ever leaves these limits, they are changed in the code.

**Audit log** (`order_events`): every change to an order (created, acknowledged, item added, discount applied, cancelled, released…) is saved with who, when and the before/after values.

## Glossary

| Term | Meaning |
| --- | --- |
| Variant | One item we sell: a combination of a product's options (Smallwolf Mouse / Black). Has its own price and stock. |
| On hand | Units physically in the store. |
| Available | On hand minus active reservations. What we may sell. |
| Reservation | A hold on stock for a website order, with an expiry time. |
| Movement | One row in the stock ledger: a + or − change with a reason. |
| China order | One order on Pinduoduo, Taobao or 1688, from one store, priced in CNY. |
| Top-up | USD exchanged for CNY in Alipay; the balance pays for China orders. |
| Average rate | CNY balance ÷ its USD value; saved on each China order. |
| Forwarder | The company that combines our China orders and ships them to Phnom Penh (LODA, CTT). |
| Batch | One forwarder shipment of one or more China orders, with one fee. Code `B-YYMMDD-NN`. |
| Parcel | One China order inside a batch. |
| Landed cost | Unit cost (CNY price ÷ rate) plus that unit's share of the forwarder fee and any China shipping. |
| On the way | A variant on a China order that hasn't arrived yet. |
| Average cost | Weighted average landed cost of the units we hold (admin only). |
| Provisional cost | Cost on a sale made before its batch was costed; recalculated later. |
| Snapshot | A copy of name, price or cost saved on the order line at sale time. |
| Business day | The day a sale counts for in reports (delivery orders after 19:30 move to the next day). |
| Exchange credit | Value of a returned unit used to pay for a new order. |
| Archive | Hide a product or variant from sale without deleting its history. |
| Order code | The human-readable order number shown to customers and used for lookups. |

## Schema changes not yet in the database

`docs/database/solid-tech-store.dbml` is the **target schema**: it follows this guide. The V1 migration (`V1__initial_schema.sql`) was written before these rules were decided, so the database is behind the DBML. The story that first uses a table migrates it to the DBML's shape, as a migration for both databases, and its issue lists the change. The same PR deletes the story's row below, so the table lists only what is still missing. Until then, don't write code against a V1 column, status or method that the DBML no longer has.

| Change from V1 | Ships with |
| --- | --- |
| `bundles` / `bundle_items`: remove the fixed `bundle_price`; add a per-unit `discount_amount`; `image_url` becomes `image_key`; CHECKs | CAT-9 #49 |
| `stock_reservations`: add `release_decided_by` and `release_reason`; remove `release_requested_by` and `release_requested_at` | INV-7 #63 |
| `order_status`: remove `out_for_delivery` and `packed`. `orders`: add `idempotency_key` (unique); CHECKs; indexes `(status, business_date)` and `(status, created_at)`. `order_items`: `unit_cost` to 4 decimals; CHECKs. `order_bundles`: CHECKs. `order_events`: index `(order_id, created_at)` | ORD-1 #64 |
| `orders`: add `pay_on_delivery` | ORD-3 #66 |
| `cancel_reason` covers "released for a walk-in" as well as "returned by courier" | ORD-5 #68 |
| `order_deliveries`: add `expected_delivered_at` (nullable; staff-entered for pickup); `address` nullable (pickup); CHECKs | ORD-6 #69 |
| `delivery_status`: keep `waiting`, `handed_to_courier`, `delivered`, `returned`; remove `failed`. `order_deliveries`: add `delivered_source` (`auto`, `courier_cost`, `staff`), required once delivered; index for the hourly job | ORD-8 #71 |
| `orders`: keep `discount_total`; add `discount_percent` (nullable), `discount_reason`, `discount_decided_by` (an admin, FK to `staff`), with a CHECK that a discount has both. `order_items`: keep `discount_amount` (bundle lines only); remove `discount_reason` and `discount_approved_by`. No discount-requests table | ORD-10 #73 |
| `products`: add `low_stock_threshold` | RCV-7 #129 |
| `products`: add `best_seller_pick` (`pin` or `hide`) and `best_seller_picked_at`, with their CHECKs | STF-10 #171 |
| Add `home_highlight` (one row at most) | STF-11 #172 |
| Add `batch_boxes` and `batch_box_items`; `stock_movements` gets `box_item_id` (unique, and required exactly for `received`) | RCV-2 #79 |
| `warranty_claims` becomes `returns`: types `defect` and `change_of_mind`, `unit_condition`, `quantity`, `reason`, `exchange_fee`, `credit_amount`; `stock_movements.warranty_claim_id` becomes `return_id` | RET-1 #81 |
| `delivery_methods`: add `transit_days`, `same_day_cutoff` (`HH:MM` text) and `allows_pay_on_delivery`; no J&T (`JNT` removed, province is VET only); CHECKs | SET-3 #91 |

- Keys stay `bigint` identity, as in V1.
- A story that migrates a table also adds that table's CHECK constraints from the DBML, with the names written there.
- The Telegram bot token and admin group chat id go in environment config, not the database.

## Open questions

Not decided, and not built: the admin does these by hand. If the store later wants a rule, Sothcheat asks his sister and the answer goes here.

| Question | Today |
| --- | --- |
| Splitting a parcel's fee between different products in one box (for example 5 mice + 5 mousepads): by each line's CNY value, by quantity, or another way? | The admin types each line's share. |
| Missing units: when the store sends replacements (maybe in a later batch) or refunds part of an order, how is it recorded, and does the money for units that never came go into the cost? | The admin enters a replacement as a new China order at ¥0 with a note. Received units cost their own price. |
| Damaged and gifted units: the store loses what they cost, but profit is only sales − cost. Should reports show that loss, and at which cost? | Not shown in any report. The movement and its note are kept. |
| Opening stock: the units already in the shop when the store starts using the system have no batch, so nothing gives them a cost. | The admin enters the quantity as a count correction with the note "Opening stock"; its cost is $0, so profit on it is too high. To settle in INV-8 (#151), before the real store runs on the system. |

## Not in v1

Ideas for later. Don't build them unless an issue asks for it.

- Editable category slugs, with a redirect from the old link.
- Read order messages from Telegram and create orders automatically, for reports.
- Use the ABA PayWay bot's payment notices in the Telegram group to mark walk-in orders completed automatically.
- Telegram alerts (manual stock changes, discount requests and notices, release requests) are PLT-7 (#40), ORD-10 (#73) and INV-7 (#63): Should for the demo, after the admin-app version works. Both carry the `store-must` label: they must be built before the real store runs on the system.
