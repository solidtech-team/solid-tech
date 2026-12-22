# Admin redesign: the handoff

Approved by Sothcheat on 2026-12-21. This file says what every admin screen looks like at each
width, in every state, and what changes from today. The rules and tokens are in
[`DESIGN.md`](../../DESIGN.md); this file doesn't repeat their values. The storefront and the POS
are in [`storefront-pos-redesign.md`](storefront-pos-redesign.md).

Read `DESIGN.md` "Layout" (above all **Keeping things apart**) before the first slice. The slices
are at the end.

- [What was wrong](#what-was-wrong)
- [Shared foundations](#shared-foundations)
- [Page kinds](#page-kinds)
- [Screens that exist today](#screens-that-exist-today)
- [Screens still to come](#screens-still-to-come)
- [Slices to build](#slices-to-build)

Pictures of the target, made with made-up data on the preview:
[Products at 1440](redesign/admin-products-1440.png) ·
[Products at 1024](redesign/admin-products-1024.png) ·
[Edit product at 1920](redesign/admin-edit-product-1920.png) ·
[Product photos](redesign/admin-product-photos.png) ·
[Movements, before and after](redesign/admin-movements-before-after.png).
They show layout and spacing. Where a picture and this text disagree, the text wins.

## What was wrong

Measured on the running app on 2026-12-21, in 19 screens and states at 375, 768, 1024, 1280, 1440,
1920 and 2560px.

| Problem | Measured | Fix |
| --- | --- | --- |
| Products table cut off | Needs 1,413px at every width, gets at most 1,200 | Name wraps, columns drop out |
| Empty sides | 250px a side at 1920, 570px at 2560; forms 466 and 786px | `page-max`, no centring below it |
| Left edge jumps | Lists and forms start at different places | One left edge for every page |
| Text too high beside icons | 1px in the menu, buttons, chips and tabs | Remove the font overrides |
| "From" stuck to the price | 2px | 8px, in one Price component |
| "Stock after" runs into "Note" | 24px, while other columns have 100px or more | Number columns last, 32px at least |
| Same fact shown twice or three times | Product count ×3; "3 left" and "3 on hand" | Once |
| Badge on every row | Green "In stock" everywhere | Badge only when low or out |
| Price louder than the name | 18px bold beside 14px | Both 14px semibold |
| Save button lost | Mid-page, with a card below it | Sticky header; bottom bar on phones |
| Page jumps when loaded | One line of text, then a full table | Skeleton rows |
| Field borders too faint | 2.74 to 2.82:1 on grey, 3:1 promised | `line-strong` is darker (done) |

## Shared foundations

**Already done in this branch:** the tokens (`line-strong`, `page-title`, `section-title`, `stat`,
the dense control sizes, `page-max`, `side-panel`, `sidebar`, `rail`) and `DESIGN.md`. Nothing uses
the new names yet. Two things change as soon as this merges: field borders are a little darker
everywhere, and the three stock figures go from 32 to 28px.

**Text.** In `packages/ui/src/styles/globals.css`, delete the `ascent-override`,
`descent-override` and `line-gap-override` lines from both `@font-face` blocks and correct the
comment above them. Add `word-spacing: 0.05em` to `body`, and `0.1em` to the 12px styles
(`caption`, `caption-strong`, `overline`): give those styles a `wordSpacing` field in
`tokens.json` and let `scripts/design-tokens.mjs` write it. Buttons and inputs don't inherit
`word-spacing` from `body` in every browser, so set it to `inherit` on them.

**Dense controls.** The admin puts `data-density="dense"` on `<html>`, except on the POS routes. It
has to be `<html>` because dialogs, sheets and menus render outside the app shell. Then, in the
admin's stylesheet:

```css
@media (min-width: 64rem) and (pointer: fine) {
  html[data-density="dense"] {
    --spacing-control-md: var(--spacing-control-md-dense);
    --spacing-control-sm: var(--spacing-control-sm-dense);
    --spacing-tap-target: var(--spacing-control-md-dense);
  }
}
```

The same block gives `input`, `select` and `textarea` the `body-sm` text size. `h-control-lg` stays
52px: the admin uses it only for the sign-in button and the count stepper. Hit areas (`hit-area-44`) keep their 4px, which makes 40px
around a 32px control.

**Price** (`packages/ui/src/components/price.tsx`): the only place that draws an amount with a word
or an old price beside it. Props: the formatted amount, `from`, `was`, and a size (`table`, `card`,
`large`). Layout as in `DESIGN.md` "Price". The two words are read as one phrase by a screen
reader: "From $29.00".

**Table** (`packages/ui/src/components/table.tsx`):
- Cells and headers get 16px side padding (`px-4`), 20px at the card's edges. Rows 56px, header 40px.
- `TableHead` and `TableCell` take `numeric`: right-aligned with tabular figures. Screens stop
  writing `text-right tabular-nums` by hand, so a header can't be aligned differently from its cells.
- **A safety net:** a cell that isn't `numeric` and follows a `numeric` one gets 48px on its left. It
  should never be needed, because number columns go last; it keeps a wrong order readable.
- The container is `overflow-clip`, not `overflow-x-auto`, so the header can stick. Only the name
  column may wrap; it does so with `whitespace-normal` and `wrap-anywhere`.

**Skeleton**, **figure strip**: see "Screen patterns" in `DESIGN.md`.

**Motion** used on every screen, with `cubic-bezier(0.2, 0, 0, 1)`:

| What | In | Out |
| --- | --- | --- |
| Hover on a button, chip, tab or link: colour | 150ms | 150ms |
| Press: scale 0.96, or 0.98 when wider than 320px | 100ms | 100ms |
| Menu: opacity, and scale from 0.95 at its trigger | 200ms | 150ms |
| Dialog: opacity, and scale from 0.96 | 200ms | 150ms |
| Side sheet and bottom sheet: slide | 250ms | 200ms |
| Old rows dimmed to 60% while a list refetches | 150ms | 150ms |
| Toast (Sonner) | its own | its own |
| Page, tab, filter, sort, row hover, anything from the keyboard | instant | instant |

With reduced motion, fades and colours stay and every slide and scale goes. Today's rule in
`globals.css` sets all durations to 0, which removes the fades too: change it to drop only
`transform`, `scale` and `translate` movement.

## Page kinds

Every page: 32px gutters (16 below `md`), 24px above the title, `max-w-page-max`, 16px between
blocks.

**List page.** Header (title, tabs if any, actions), then one card: toolbar, table, footer.
- Toolbar: search on the left, up to 448px; filters after it; sort on the right. Padding 12/20.
  Below `md`: search on its own line, then filters and sort on one line that scrolls sideways.
- Footer: "1–20 of 25" on the left, Previous and Next on the right. With one page: only the count.
- The count shows only there (and in a tab, when the page has tabs).

**Form page.** Back link, then a sticky header with the title, Cancel and Save. Main column and a
384px side column from `xl`; one column below. Below `lg` the tab bar hides and Save is pinned to
the bottom, full width, with Cancel in the header as the back link.
- The sticky header gets a `line` bottom border once the page has scrolled.
- A failed save puts the `ErrorSummary` under the header, across both columns, and moves focus to it.

**Detail page.** Back link, header with the thing's name and its one main action, then a main column
and, when there is enough to fill it, a side column like a form's. With no side content, the main
column takes the full width.

**Dialog or sheet.** A dialog (480px) for one decision or up to three fields. A side sheet (520px)
for a form that belongs to a list. Below `md`: a centred dialog with 16px margins, a full-screen
sheet.

**Every page's states**

| State | What shows |
| --- | --- |
| First load | Nothing for 200ms, then the header as it will be and skeleton blocks for the rest |
| Refetch | Old content at 60%; `aria-busy` |
| Load failed, nothing to show | The `LoadError` callout in the card, with Try again |
| Load failed, old content there | The callout above the old content |
| Empty | 56px `shelf` circle with an icon, `section-title`, one sentence, one `secondary` button |
| No match | The same, naming the search, with "Clear search" |
| Page past the end | "Nothing on this page" and "Go to first page" |

## Screens that exist today

### App shell

| Width | Layout |
| --- | --- |
| Below 1024 | Bottom tab bar: Overview, Sell, Orders, Stock, More. As decided on 2026-12-14 |
| 1024 to 1279 | 80px rail: logo, items as a 20px icon over a `caption` label, account at the bottom |
| From 1280 | 232px sidebar: logo and store name, items in four groups, account at the bottom |

- **Rail items** are 56px high and at most 64px wide; "Customers" fits on one line at 12px. The
  theme button and Sign out move into a menu that opens from the avatar.
- **Sidebar items** are 40px with a 20px icon. Groups have 16px between them and no labels.
- **The person's name** gets a tooltip when it is cut off, and shows in full in the avatar menu. The
  sidebar uses the same avatar menu (theme, Sign out), which frees the 44px the sign-out button
  took from the name. In the sidebar a 16px chevron at the right of the row shows that it opens a menu.
- The orders count stays: a number at the end of the Orders row, a dot-badge on the icon in the rail
  and tab bar.
- **States:** hover `shelf`; active `primary-soft` with `primary` text; focus ring inside the
  sidebar's padding.
- **Motion:** hover 150ms. The active item changes instantly. The More sheet slides 250/200ms.
- **Changes:** 220 → 232px; 24 → 20px icons; the rail is new; hover is visible; content isn't
  centred.

### Sign in and Choose password
- One 440px card in the middle of `surface-sunken` at every width. Below `md` it takes the full
  width minus 16px, with 24px of padding (32 from `md`).
- Title in `page-title`. Fields and the button are full width; the button presses to 0.98.
- **States:** wrong name or password shows the callout above the fields and keeps the name typed;
  API not reached shows the Wi-Fi callout; while signing in, the button is disabled and says "Signing
  in…". The password checklist ticks with a 150ms fade.
- **Changes:** title size and field spacing (16px) only.

### Admin-only page (an employee opens Reports or Settings)
- The empty-state pattern, left at the top of the page column rather than in the middle of the
  screen, with a button back to Overview. No change in words.

### Overview
- Only a placeholder exists. See "Screens still to come".

### Products
`apps/admin/src/features/catalog/products-page.tsx`, `products-header.tsx`

- **Header:** "Products", New product on the right, then the tabs Products and Categories with their
  counts. The subtitle goes: the tab has the count.
- **Active and Archived** (admins only, from #154): chips at the left of the toolbar, Active selected
  by default and kept out of the URL (`?status=archived` for the other), as on Categories. No All
  chip: the two lists never mix.
- **Columns, in this order:**

| Column | Shows | Align | From |
| --- | --- | --- | --- |
| Product (40%) | 40px photo, name (link, two lines at most), "2 variants" when there is more than one | left | 768 |
| Category | Name | left | 768 |
| Warranty | "180 days" | left | 1280 |
| Delivery fee | "By method" or "$2.00 flat" | left | 1280 |
| On hand | Number; with a badge on its left when low or out | right | 768 |
| Price | Price component, size `table` | right | 768 |

- **Below 768:** stacked rows. Line 1: photo, name (two lines), and a badge only when low or out.
  Line 2, in `body-sm`: "From $29.00 · On hand 6". Category, warranty and fee are on the product's
  page. New product is the round floating button.
- **Rows:** the whole row opens the product (admins). For an employee the row isn't a link and has no
  hover.
- **Low stock** keeps today's rule (5 or fewer) until RCV-7 (#129) brings the threshold. The badge says
  "Low stock"; the number beside it says how many. Setting it: "Low stock at" under New and Edit product.
- **"From":** today it shows for any product with several variants, even when they all cost the same.
  It should show only when prices differ. The list response has only the lowest price, so this needs a
  small contract change (slice 3).
- **States:** loading shows 10 skeleton rows; long names wrap to two lines, then "…", with the full
  name in `title`; archived rows in `ink-muted` with an "Archived" badge.
- **Motion:** page kinds only. Sorting and paging are instant, with the old rows dimmed.

### Products: search results (variants)
`variant-search-results.tsx`

- Same page; the table shows variants: **Product and variant** (40%: name, then the variant in
  `caption`) · **Available** (number, with a badge when low, out or archived) · **Avg. cost** (admins
  only, 16px lock in the header) · **Price**.
- The footer says "1–20 of 34 variants". The toolbar keeps the words typed; Escape clears them.
- **Below 768:** name, variant, then "Available 6 · $29.00". Average cost shows on the third line for
  admins, with the lock.
- **Changes:** number columns last; the Edit column and the second count go.

### Categories
`categories-page.tsx`, `category-sheet.tsx`

- Same header and tabs as Products. "In use" and "Archived" become **chips** in the toolbar instead of
  a second row of tabs.
- **Columns:** Category (name, and the sub-category line it has today) · Products on sale (number) ·
  the row's one button: Sub-category on a main category in use, Unarchive on an archived one.
  Sub-categories indent 24px, as today. The row opens the edit sheet, so there is no Edit button;
  the name is the button a keyboard reaches. An archived row doesn't open, like a deactivated
  person's: its main category may be archived too, and then a save is refused. It is unarchived
  first.
- The table fills the card like every other; the name column takes the spare space.
- **Sheet:** 520px, fields 16px apart, actions pinned at its bottom.
- **States:** as today: Archive refused keeps its message in the sheet; a sub-category whose main
  category is archived says "Unarchive Mice first." under its name, and its Unarchive button is off.
- **Below 768:** stacked rows: name, products on sale, and the row's button at the right.

### New and Edit product
`product-form.tsx`, `product-photos-card.tsx`, `product-options-editor.tsx`, `product-links-panel.tsx`

| Width | Layout |
| --- | --- |
| Below 1024 | One column: Details, Photos, Options, Variants (or Price), Where we buy it. Tab bar hidden, Save pinned at the bottom |
| 1024 to 1279 | The same column, full width, with Cancel and Save in the sticky header |
| From 1280 | Main: Details, Options, Variants. Side (384px): Photos, Where we buy it |

- **Details:** two columns from `xl`. Left: Name, Category, and Warranty beside Flat delivery fee.
  Right: Web address, Description. One column below, with the two short fields side by side from `md`.
- **Low stock at** (RCV-7, #129, so not in slice 9). In Details, under Warranty and Flat delivery fee: a
  segmented control with **Store default (3)**, **5**, **10** and **Other**. The 3 is the store setting, so
  it changes with it.
  - It is optional. Store default is selected at first, and nothing is stored for it (`null`), so the
    product follows the setting when that changes.
  - Other opens a number field beside it, with the focus in it: a whole number, 0 or more. Left empty, it
    means the store default. A saved number that isn't 5 or 10 shows as Other with its number.
  - Help text: "Staff see Low stock when this many or fewer are left."
- **Photos** ([picture](redesign/admin-product-photos.png); sizes under "Product photos" in `DESIGN.md`).
  Tiles of 150px with a menu each don't fit a 384px column. Instead, one large photo and small tiles:
  - **The large photo** is the open one: the thumbnail at first, then the tile that was tapped. What can be
    done with it sits beside it, in words: "Use as thumbnail", Adjust, and a trash button for Remove. No
    ⋯ menu.
  - **Choosing the thumbnail** is two taps: the tile, then "Use as thumbnail". The star tag moves to that
    tile and the button turns into "This one is shown in lists". It is saved with the form.
  - **The tiles** are 80px, four per row, then the Add tile until there are 10. They keep their order when
    the thumbnail changes.
  - **Adding:** the Add tile, or drop files anywhere on the card; the card's border turns `primary` while
    files are over it. The last photo added opens, because it is the one to check and adjust.
  - **Removing** keeps the photo open under its veil with Undo. The tile fades to 0.4.
  - **From 768 to 1279,** where the card is as wide as the page: the large photo on the left at 320px, the
    buttons and tiles on its right. Below 768: as in the side column, with 44px buttons.
  - **States:** none yet: the drop zone, and "The first photo becomes the thumbnail"; preparing: the new
    tile spins; full: no Add tile and "10 of 10"; too small, wrong type or failed: today's messages, under
    the tiles.
  - **Keyboard:** the tiles are one group; arrows move and open. After Remove the focus goes to Undo.
- **Photos for each colour** (CAT-5, #45, so not in slice 9). The same card, once the product has options:
  - Under the large photo: "This photo shows for", then chips: All, and the values of the option the photos
    follow. That option is picked once, at the top of the card ("Photos follow: Color"), and only when the
    product has more than one. Nothing new is stored: when the page opens, it is read from the links.
  - Saving links the photo to every variant with the chosen values (`variant_images`). All links it to
    every variant.
  - Left and right buttons move the open photo one place, and that is the order customers see. Dragging a
    tile does the same with a mouse.
  - A colour with no photo of its own is named under the tiles: "Gray Orange has no photo yet." It is a
    note, not an error.
- **Variants:** Variant · Stock · Price, with the price input last and right-aligned, 128px wide. Today
  Stock follows the right-aligned price and runs into it.
- **Where we buy it** saves on its own, unlike the rest of the page. Its note says so: "Links save as
  soon as you add them."
- **Unsaved changes:** Save is enabled only when something changed. Leaving with changes asks first
  (a dialog: "Leave without saving?", Stay, Leave).
- **States:** loading shows the header and two skeleton cards; saving disables the form's buttons and
  the button says "Saving…"; a failed save as in "Form page"; a small photo keeps today's warning.
- **Photo crop dialog:** 520px; full width minus 16px on phones. The slider is 44px high on touch.
- **Motion:** a removed option closes instantly. Removed photos fade under the veil in 150ms.

### Stock
`stock-page.tsx`

- **Header:** "Stock". The subtitle stays only while a filter or search is on, because it then says
  what is shown ("3 variants out of stock"). It sits beside the title, so the list doesn't move when a
  filter turns on.
- **Columns:** Variant (40%: 40px photo, product name, variant) · Last change (badge and change, then
  the date in `caption`; from 1024) · Reserved · On hand · **Available** (semibold). Out of stock
  shows its badge left of the 0.
- Reserved is a plain number in `ink-muted` when 0, and `primary` when above 0. The badge goes.
- Archived variants keep their own section on `surface-sunken`.
- **Below 768:** as today, with the badge only when out.
- **States and motion:** list page.

### A variant's stock
`variant-stock-page.tsx`, `movements-panel.tsx`

- **Header:** back link; 64px photo, product name (`page-title`), variant under it; Correct count on
  the right (full width under the name below `md`).
- **Figure strip** instead of three big tiles: On hand · Reserved · Available, each with its footnote.
  One card, about 96px high. Two per row below `md`, Available across both. Reserved above 0 is in
  `primary`; no coloured ground.
- **Movements:** When (176px) · What happened (200px) · Note (takes the rest, wraps) · By (200px) ·
  Change · Stock after. Below 1280 the name moves under the date in `caption`, so a long note keeps its room.

  Today Note comes right after Stock after, 24px away. With the numbers last, the smallest gap is 61px.
- Count correction is a `neutral` badge.
- When RET and INV-7 arrive, the active reservations (order codes) go in a side column from `xl`.
- **Below 768:** as today: badge and change on line 1, the note, then date, person and stock after.
- **States:** no movements: "No changes yet."; not found: the callout with a link to Stock.

### Correct count dialog
`count-dialog.tsx`

- 480px. Counted number with the stepper, the note under it, then the result row ("23 → 22, 1 fewer").
- **States:** the count equals the stock: Save is off and says why; stock changed meanwhile: a warning
  callout with the new number, and the count stays as typed; fewer than reserved: a warning before Save.
- Focus starts in the number, with its text selected. Enter saves.
- **Motion:** dialog. The result row changes instantly while typing.

### Staff (a Settings tab)
`staff-page.tsx`, `staff-sheet.tsx`, `settings-header.tsx`

- **Header:** "Settings", tabs, and **Add staff member on the right of the header**, not inside the card.
- **Columns:** Staff member (36px avatar, name, username in `caption`) · Role (`neutral` badge) ·
  Status (blank when active; "Temporary password" `warning`, "Deactivated" `neutral`, with the Reactivate button at the
  right of the column; under the name below 768). The row opens the edit sheet, which already holds Reset password and Deactivate, so
  there is no Edit button; the name is the button a keyboard reaches. A deactivated person's row keeps
  its Reactivate button and doesn't open.
- **Below 768:** the same in a stacked row. The
  page leaves 88px under its last row, so the round button never covers it.
- **Sheet and dialogs:** as today, with 16px between fields and the new title style.

### Settings (Store rules)
- A placeholder today. See below.

### Design-system page (development only)
- Add samples for every slice: the new type styles, dense and touch controls side by side, Price in its
  three sizes, a table with number columns, the figure strip and the skeleton. It is where a reviewer
  checks a component first.

## Screens still to come

Build each one from the page kinds above. What is special about each:

| Screen (story) | Kind | Notes |
| --- | --- | --- |
| Overview (RPT-1) | Its own | Stat cards: 2, 3, then 5 per row. Under them, two columns from `xl`: orders to handle, and low stock |
| Orders (ORD-2) | List | Status chips with counts. Order (code, time) · Customer · Status · Payment · Delivery · Items · Total. Delivery from 1280, Items from 1024. Total last |
| Order detail (ORD-2 to ORD-9) | Detail | Main: progress steps, lines, payments, history. Side: customer, delivery, hold. The next step is the header's main action |
| Telegram order (ORD-7) | Form | Side: the total from the API and Create order, sticky. Pinned bar on phones |
| Customers (SET-4) | List | Customer · Phone · Last order · Orders · Spent |
| Customer | Detail | Figure strip (orders, spent, last order), then their orders |
| Warranty (RET-1 to 3) | List, form | Find by order code or phone. Claim · Item · Opened · Status |
| Buying: China orders, Batches, Top-ups (RCV-2 to 7) | List with tabs | Money and weight columns last. CNY and USD in separate columns, with the currency in the header |
| Cost a batch (RCV-3), Receive (RCV-2) | Form | Inputs in a table: the input is the last column, 128px, right-aligned. Below `md` it goes full width under its name |
| Reports (RPT-1 to 5) | Its own | Date range in the header. Figure strip, chart, then a table. All cost and profit columns carry the lock |
| Settings, Delivery methods, Forwarders (SET-2, 3) | Form, list | Settings rows at most 720px wide, with the 184px contents list on the left from `xl`. Each row saves on its own |
| Bundles (CAT-9) | List, form | Bundle · Runs · State · Normal total · Bundle price |
| Receipts | Detail | The 400px receipt card, left-aligned, with Print in the header |

For every table: text first, numbers last, the most important number at the far right.

## Slices to build

In this order. Each one works on its own and is one small PR. "Look" means: at 375, 768, 1024, 1280,
1440, 1920 and 2560px, light and dark, with an 80-letter product name.

1. **Text sits right.** `globals.css`: font overrides out, word spacing in (with the 12px styles through
   `tokens.json` and the script), reduced motion keeps fades.
   *Check:* in the browser, measure a menu item, a button and a chip: the middle of the capitals is
   within 0.5px of the icon's middle at 100%, 125%, 150% and 200%. `pnpm lint:design` passes. This also
   changes the storefront and the POS.
2. **Price, table and skeleton components.** `price.tsx`, `skeleton.tsx`, `table.tsx` (`numeric`, padding,
   row height, safety net), samples on the design-system page.
   *Check:* a component test that "From" and the amount are 8px apart (`gap-2`) and read as one phrase;
   the sample table with every column type has 32px or more between letters.
3. **Products list.** Column order, Price, On hand, no slug, no Edit column, sticky header, footer count,
   skeleton rows, stacked rows. Contract: the list says whether a product's prices differ.
   *Check:* `scrollWidth` equals `clientWidth` on the table at every width from 768; "From" is missing on
   a product whose variants cost the same, for both databases; an employee sees no cost and no link.
4. **Page width and shell.** `app-shell.tsx`: `page-max`, no centring below it, 232px sidebar, groups,
   20px icons, hover, avatar menu, the rail. *Check:* the title's left edge is the same on Products, New
   product, Stock and Staff; the rail at 1024 and 1279, the sidebar at 1280; keyboard order; tab bar
   unchanged.
5. **Dense controls and admin type.** `data-density`, the media block, `page-title` and `section-title` in
   the cards, sheets and dialogs of the admin only. *Check:* 40px buttons with a mouse at 1024, 44px at
   1023 and with touch emulation; a dialog opened from the POS keeps 44px; the storefront doesn't change.
6. **Stock list and a variant's stock.** Column orders, figure strip, neutral count correction. *Check:* the
   smallest gap between columns is 32px or more with the note "1 missing after Sunday count"; existing
   tests pass with the new column order.
7. **Search results and Categories.** Variant columns, chips for In use and Archived, rows that open
   the sheet. *Check:* the back button restores the chip; a keyboard can open every row.
8. **Staff and Settings header.** Add button in the header, rows that open the sheet, neutral roles, room under the last row.
   *Check:* at 375 the round button covers no text when scrolled to the end.
9. **Product form.** Two columns, sticky header, pinned Save on phones, Variants columns, leave warning.
   Its Photos card (one large photo, small tiles) can be its own PR.
   *Check:* with an 80-letter name and 6 variants; failed save moves focus to the summary; Save is
   reachable without scrolling at every width; with 0, 1 and 10 photos, change the thumbnail by keyboard and
   by touch, and save.
10. **Sign in, Choose password, admin-only page, dialogs.** The remaining titles, spacing and loading states.
    *Check:* look at every state listed above.
11. **The spacing check.** Extend the planned `pnpm design:check` (#106) so these mistakes fail in CI. On
    every route at 375, 1024 and 1440px it measures text edges and fails when: two columns' text is less
    than 32px apart; a word and an amount in a Price are less than 8px apart; a text column follows a number
    column; a table is wider than its container; a header and its cells are aligned differently.
    *Check:* it fails on a copy of today's movements table and passes on the new one.
    Built as `pnpm design:check` (`scripts/design-check.mjs`), with no new package: it drives the
    installed Chrome. It covers the admin; the token and tap-size checks of #106 come later.
