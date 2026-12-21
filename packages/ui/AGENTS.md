# AGENTS.md — packages/ui

`@solid-tech/ui`: the one theme and the shared shadcn components (style `base-nova`, Base UI)
for the admin, the POS and the storefront. Root rules: `../../AGENTS.md`; the design rules:
`../../DESIGN.md`.

## What's here

```
src/
├─ styles/globals.css   the stylesheet both apps import (`@solid-tech/ui/styles.css`)
├─ styles/tokens.css    GENERATED from docs/design/tokens.json by `pnpm design:tokens`; never edit
├─ components/          shadcn primitives, restyled to DESIGN.md (button, badge, input, ...)
└─ lib/utils.ts         `cn()`
```

Import from the apps: `import { Button } from "@solid-tech/ui/components/button";`

## Tokens in code

| DESIGN.md                                      | Tailwind class                                                                                                                                              |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Colour `surface`, `ink`, `primary`, ...        | `bg-surface`, `text-ink`, `border-line`, `bg-primary`, `text-on-primary`                                                                                    |
| Type style `label`, `body-sm`, `price-lg`, ... | `type-label`, `type-body-sm`, `type-price-lg` (sets size, line height, weight, tracking; numbers get tabular figures)                                       |
| Spacing `1`–`16`                               | `p-4`, `gap-3`, ... only these steps: 0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16                                                                                    |
| Sizes                                          | `h-control-md`, `h-control-sm`, `h-control-lg`, `size-tap-target`, `h-topbar`, `max-w-page-max`, `max-w-content-max`, `w-side-panel`, `w-sidebar`, `w-rail` |
| Radius                                         | `rounded-sm` 4px, `rounded-md` 6px, `rounded-lg` 10px, `rounded-full`                                                                                       |
| Shadow                                         | `shadow-border`, `shadow-border-hover`, `shadow-pop`, `shadow-sheet`                                                                                        |
| Dark theme (admin only)                        | `.dark` on `<html>`; a `.light` element inside it stays light (the POS)                                                                                     |

Tailwind's own palette, radii, shadows and text sizes are switched off, and `pnpm lint:tokens`
(CI) rejects arbitrary values (`p-[13px]`), colour literals, `text-sm`-style sizes and spacing
steps outside the scale. shadcn role classes (`bg-muted`, `text-muted-foreground`,
`border-input`) still work and point at our tokens, but prefer the token names.

## Adding a component

1. From this folder: `pnpm exec shadcn add <component>` (the CLI version pinned in
   `package.json`, never `shadcn@latest`). It lands in `src/components/`.
2. Restyle it to `DESIGN.md` before anyone uses it: token classes only, controls at
   `h-control-md` (44px) with a 44px hit area, `rounded-md`, `type-label` text, the focus ring
   from `globals.css` (remove shadcn's `focus-visible:ring-*`), overlays on `bg-scrim`. Read the
   `shadcn` skill's `design-system.md` (Steps 4 and 5) for how.
3. Show it in every state on the admin design-system page
   (`apps/admin/src/features/design-system/`).
4. `pnpm check`, `pnpm lint:tokens`, `pnpm build:web`.

Added so far: button, badge, input, label, field, card (the DESIGN.md "Panel"), table (`numeric`
on a number column's head and cells), price (every amount with "From" or an old price), skeleton,
tabs, separator, dialog, sheet, callout (shadcn `alert`; tones warning, danger, success, quiet),
error-summary (the callout at the top of a form: links to each wrong field and takes focus, or
one notice), photo-tile (a square product photo, or the box outline), chip (`ChipGroup` with one `Chip`
always selected), count-stepper (a whole number with One fewer / One more), dropdown-menu, slider (one
value) and sonner (the `Toaster`, mounted once per app with its theme, `toast` and
`toastNotice`). How
screens show API errors: "Frontend state and validation" in the root `AGENTS.md`. Everything else
gets added by the first issue that needs it.
