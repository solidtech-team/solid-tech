# Storefront and POS redesign: the handoff

Asked for by Sothcheat on 2026-12-21, together with the [admin redesign](admin-redesign.md). Today
both are placeholder pages, so nothing has to be migrated: each story builds its screen this way from
the start. The rules and tokens are in [`DESIGN.md`](../../DESIGN.md); start with "Keeping things
apart".

Content, wording and flow still come from the Design canvas. This file replaces the canvas's widths,
spacing and card layouts, and adds the widths it never drew.

Pictures, with box outlines in place of photos:
[phones](redesign/storefront-pos-phones-375.png) (list, product, checkout, POS, home) ·
[home at 1920](redesign/storefront-home-1920.png) ·
[list at 1440](redesign/storefront-list-1440.png) ·
[product at 1440](redesign/storefront-product-1440.png) ·
[checkout at 1440](redesign/storefront-checkout-1440.png) ·
[POS at 1440](redesign/pos-sale-1440.png).

## What changes from the canvas

| Canvas | Now | Why |
| --- | --- | --- |
| 1,200px column on a laptop | Home, lists and products fill the screen up to 1,760px | At 1920 the old column left 360px empty on each side |
| 4 cards per row at every laptop width | 5 from 1280, 6 from 1536 | Wide screens show more products, not more empty space |
| Price and stock badge on one line | Price, then the stock line under it | "From $29" and "Out of stock" don't fit side by side on a 165px phone card |
| 80px top bar on a laptop | 64px | More room for products |
| Colour circles for options | Text buttons | Options are free text in the database; there is no colour value to draw |
| Price inside the Add to cart button | Price beside the button | The price stays readable and the button's words stay short |
| POS photo cards, two to three rows on a laptop | Photo-and-text tiles, about 20 in view at 1440 × 900 | A walk-in sale should take under a minute |
| POS photos cut to 4:3 | Square, 64px | Every photo is a square |

## Storefront

Light only, touch sizes at every width (44, 36 and 52px).

### Every page

- **Gutters** 16px below 768, 32px from 768. **Width** up to `page-max`; the cart, checkout and order
  pages up to `content-max`.
- **Top bar**, sticky, on `shelf-deep`, its content on the same edges as the page.
  - Below 1024: 56px. Menu, mark, then search and cart on the right. On the product page, a back
    button replaces the menu.
  - From 1024: 64px. Mark and name, main categories, search (up to 560px), cart. Categories that don't
    fit go under "More".
  - Cart, checkout and order pages: only the back button, the mark and the name.
- **Menu** (below 1024): a sheet from the left with every category, then Telegram and phone.
- **Search** below 1024 opens over the top bar with the keyboard up; Back or Escape closes it.
- **Footer** on `shelf-deep`: one column on phones, three from 768. 64px of space above it.
- **Loading** is mostly invisible, because the server sends the page ready. Moving between pages in the
  browser shows skeleton cards after 200ms. Photos fade in over the `shelf` in 150ms, in a box that
  already has their size, so nothing jumps.
- **Failed:** a callout with "Try again" and the Telegram link. Never a blank page.

### Product card

From top to bottom: square photo (quick add 8px from its corner), 12px, name (`label`, two lines at
most), 4px, one `caption` line, 8px, the price on its own line, 8px, the stock line.

- **The caption line** lists the first option's values ("Ice Blue, Black, Gray Orange"), cut off on one
  line. No counting and no plurals ("3 colours"), since option names are free text. A product with one
  variant shows that variant's name, or nothing.
- **"From $29"** only when the variants' prices differ.
- **Stock line:** "In stock" `success`, "3 left" `warning`, "Out of stock" `danger`.
- **Sold out:** no quick add. The card still opens the product.
- **Bundle:** "Bundle deal" badge in the photo's top left corner; the normal total struck through, 8px
  after the bundle price.
- **Hover** (mouse): the name turns `primary`, 150ms. The photo doesn't zoom.
- Cards in a row line up at the top. A two-line name pushes only its own price down.

### Home `/`

| Width | Highlight | Best sellers | Categories |
| --- | --- | --- | --- |
| Below 768 | Text, then photo | A sideways row of 160px cards, the next one peeking | 2 per row |
| 768 to 1023 | Text left, photo right | 3 per row | 3 per row |
| From 1024 | The same, photo at most 420px high | 4, 5 or 6 per row, one row | 4 per row |

- The highlight sits on `shelf`, edge to edge, with its content in the page column.
- One row of best sellers, never two: "See all" has the rest.
- **States:** fewer best sellers than fit: left-aligned, no stretching. No highlight set: the page starts
  with Best sellers.

### Category list `/c/$categorySlug`

- `headline`, then sub-category chips on the left and Sort on the right. Below 768 the chips scroll
  sideways and Sort sits beside the title.
- 24 products a page, then Previous and Next as links, so Google can follow them.
- **States:** loading 12 skeleton cards; an empty category shows "Nothing here yet" and a link to all
  products; an old or wrong link gets a real 404 page with the categories.
- **Motion:** changing chip, sort or page is instant.

### Product `/p/$productSlug`

| Width | Photos | Details |
| --- | --- | --- |
| Below 768 | Full width, swiped sideways, "2 / 5" in the corner | Under them |
| 768 to 1023 | One large photo, thumbnails under it | Under them |
| 1024 to 1535 | Two per row | 400px column on the right, sticky |
| From 1536 | Two per row | 480px column, 64px from the photos |

- With **one photo** from 1024 up: that photo, at most 760px wide, and the details beside it, 48px away.
- **Order of the details:** name (`headline`), price (`price-lg`), stock badge, options, Add to cart,
  warranty, delivery, "About it" (the description, 65 characters a line), "Also available".
- **Options:** one group per option, "Color: Ice Blue" as its label, 44px text buttons under it. A value
  that is sold out with the others picked stays pickable, dashed and struck through, and the stock badge
  says why. A product with one variant shows no picker (CAT-10).
- **Picking** changes the price, stock and photos at once, with no animation, and puts the variant in the
  URL. The new price and stock are announced politely.
- **Add to cart** (`control-lg`) turns into "Added" with a check for 2 seconds, and the cart count
  changes. No toast and no jump to the cart. Out of stock: the button is off and says "Out of stock", with
  "Message us and we'll tell you when it's back" and the Telegram link under it.
- **Phones:** price on the left and Add to cart on the right, pinned at the bottom with the safe area. The
  page leaves room under its last line.
- The canvas's "Specs" table and "Good to know" box have no field in the database. Leave them out;
  the description holds that text.

### Bundle `/bundles/$slug`

The product page's layout. In place of options: the items, each with its photo, name, quantity and price,
and a picker where the customer chooses. Then the normal total struck through, the bundle price, and Add
bundle to cart. When an item runs out the bundle can't be added, and that item says so.

### Cart `/cart`

- Up to `content-max`. From 1024: lines on the left, a 400px summary on the right, sticky. Below: one
  column, with "Go to checkout" pinned.
- **Line:** 72px photo; name (two lines), then variant and price each in `caption`; line total on the
  right, 24px from the name; the quantity stepper under it, Remove at its right.
- **States:** more than is available: the number is capped and the line says "Only 2 left". Sold out
  since: the line is dimmed, says "Out of stock", and checkout waits until it is removed. Empty: "Your
  cart is empty" and a link to the shop. Until the saved cart is read, skeleton lines (never "empty").
- **Motion:** changing a quantity is instant. A removed line goes at once, with a toast that has Undo.

### Checkout `/checkout`

- Up to `content-max`. From 1024: form on the left, the order in a 400px `surface-sunken` panel on the
  right, sticky, with the total and the button. Below: form, order, total, button, in that order; the
  button isn't pinned, so the total is read first.
- **Form:** Phone (full width), Name and Telegram username side by side from 768, then delivery as choice
  cards (64px at least, 8px apart), then Address, hidden for pickup.
- **Choice card:** name and explanation on the left, its fee on the right, 16px apart at least.
- The total comes from the API and updates when the delivery changes: the old total dims until the new one
  arrives, and the button waits.
- **States:** wrong phone: the error under the field, and the summary at the top; something sold out
  meanwhile: a callout naming the item, and nothing is reserved; sending: the button says "Placing your
  order…" and can't be pressed twice; not reached: the Wi-Fi callout, with everything typed kept.

### Order `/order/$code`

One centred column, 560px. Order code in `headline` with Copy, what happens next, "Open Telegram" as the one
primary button, then the items and total. An order past its hold says so, and what to do.

## POS

Light only, in the admin app, filling the whole screen with no maximum. Touch sizes everywhere, also on a
laptop. No sidebar and no tab bar: a 56px top bar with Menu, the page's name, and "Your sales today" (a
link to the list).

### Sale `/pos`

| Width | Products | Cart |
| --- | --- | --- |
| Below 768 | One tile per row | Bar at the bottom; opens as a full-screen sheet |
| 768 to 1023 | 2 tiles per row | The same bar |
| From 1024 | As many 288px tiles as fit: 2 at 1024, 3 at 1440, 5 at 1920 | 380px on the right, always in view |

- **Search** has the focus when the page opens on a laptop. Typing anywhere goes to it. On a phone it
  doesn't open the keyboard by itself.
- **Browsing shows products; searching shows variants** ("smallwolf black"), so one tap adds the right one.
- **Tapping a tile** adds the variant. When a product has several, a sheet asks which one first, with each
  variant's price and stock.
- **Tile:** see "POS product tile" in `DESIGN.md`. Tiles in a row share a height.
- **Cart line:** name (two lines) and line total on one row, 24px apart; "Blue · $35 each" under the name;
  a 44px stepper. One fewer than 1 removes the line.
- **Total** at the bottom: USD in `price-lg`, riel under it, then Charge (`control-lg`, full width).
- **States:** empty cart: "Tap a product to add it", Charge off; more than is available: + is off and the
  line says "Only 2 left"; total loading: the old one dims, Charge waits; not reached: a callout above the
  products, and the cart stays; no match: the empty state with "Clear search".
- **Motion:** adding is instant (the ring and "1 in cart" appear at once). Press 0.98 for 100ms. The cart
  sheet slides 250/200ms.

### Take payment

- From 1024: payment on the left, at most 720px wide; the sale stays on the right with Complete sale. Below:
  one column, Complete sale pinned.
- Left to pay in `amount-xl`, riel under it. Then method chips, currency, the amount (64px field) and quick
  amounts. Change to give in a `success-soft` box, in `price-lg`.
- **States:** paid too little: Complete sale is off and says "$30.00 left to pay"; saving: "Completing…",
  pressed once; an item sold out meanwhile: a callout naming it, and the payments stay.
- **Motion:** none on the numbers; the change box appears instantly.

### Sale done, my sales, discount, release

- **Done:** the 400px receipt in the middle, New sale as the primary button with the focus on it, so Enter
  starts the next one.
- **My sales:** total in `display`, then 64px rows: time · items · amount, the amount last. At most 720px.
- **Discount and release:** dialogs from 768, full-screen sheets below. Order and content as on the canvas.

## To settle before their stories start

These are gaps between the canvas and what the stories and database have. None blocks the redesign.

1. **Best sellers and the home highlight** have no story, endpoint or place where an admin sets them.
2. **Quick add** needs the listing to say whether a product has one variant or several.
3. **"From"** needs the listing to say whether prices differ (STF-1 asks for it). The staff list needs the
   same; see slice 3 in the admin handoff.

## Slices to build

They follow the stories already on the board. The first five slices of the admin handoff come first,
because Price, the text fix and the skeleton are shared.

1. **Storefront shell:** top bar, menu, footer, page width. *Check:* at 375, 768, 1024, 1440, 1920 and 2560,
   the bar and the page share their edges.
2. **Product card and category list** (STF-1, #50). *Check:* an 80-letter name, "From $1,234.50" and "Out of
   stock" on a 375px phone; nothing touches or gets cut off.
3. **Product page** (STF-2, #51), with CAT-10's one-variant case (#141). *Check:* products with 0, 1, 2 and
   10 photos at every width; every option reachable by keyboard.
4. **Cart** (STF-3, #52). *Check:* reload keeps the cart, with no flash of "empty".
5. **Checkout and order page** (ORD-1, #64). *Check:* double tap makes one order; every state above.
6. **Bundles** (STF-5, #54) and **"Also available"** (STF-7, #56).
7. **Home,** once gap 1 is settled.
8. **POS sale** (POS-1, #74): tiles, search, cart, variant sheet. *Check:* 20 tiles or more in view at
   1440 × 900; add, change and charge by keyboard alone; controls stay 44px on a laptop.
9. **POS payment and done** (POS-2, #75). *Check:* a split payment in USD and KHR; Complete can't be pressed
   twice.
