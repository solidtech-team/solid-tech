# AGENTS.md — apps/storefront

Owner: Sophorn. TanStack Start (SSR for SEO). Slugs in URLs, prices only from the
server, no cost fields ever.

The skeleton (folder structure only, no UI design yet) was scaffolded by Sothcheat in #7;
Sophorn builds the features on it. Root rules: `../../AGENTS.md`.

## Layout

```
src/
├─ routes/              thin file-based routes, rendered on the server
│  ├─ __root.tsx        HTML document, <head> meta; router context holds the QueryClient
│  ├─ index.tsx         /
│  ├─ c/$categorySlug   /c/mice
│  ├─ p/$productSlug    /p/smallwolf-mouse
│  ├─ bundles/$slug     /bundles/starter-kit
│  ├─ cart, checkout
│  └─ order/$code       order page (the code is guessable today: token planned in #15)
├─ features/            catalog, cart, checkout
├─ components/          shared UI
├─ lib/                 API client setup, money formatting
├─ router.tsx           new router + QueryClient per request on the server, one in the browser
└─ routeTree.gen.ts     generated on dev/build; committed, never edited
```

## Rules

- URLs use slugs and codes, never database ids. Every product, category and bundle page sets
  its own `<title>` and meta description in the route's `head` (SEO).
- Prices, totals, delivery fees and discounts come from the server; the browser only displays
  them. No cost or profit field ever reaches this app.
- Data comes from the generated hooks in `@solid-tech/api-client`; never hand-written fetches.
- Routes stay thin; a feature never imports another feature.
- Forms (checkout): React Hook Form + Zod, building on the generated schemas in
  `@solid-tech/api-client/zod`. Search params (filters, sort, page) are validated with Zod in
  the route's `validateSearch`.
- State: see "Frontend state and validation" in the root `AGENTS.md`. The cart is a Zustand
  store in `features/cart/` with `persist` to localStorage (variant ids + quantities only).
  Pages render on the server, where localStorage doesn't exist: create the store with
  `skipHydration: true` and call `persist.rehydrate()` in a `useEffect`, so the server HTML and
  the first browser render match (empty cart, then the saved one).
- Server-side data loading: the `/api` dev proxy only exists in the browser. The first card
  that loads data on the server (route `loader`) adds a server-side API base URL and the
  TanStack Router + Query SSR integration.

## Libraries

Read the root `AGENTS.md` "Libraries" rule first. Versions are exact in `package.json`. The shared
libraries (React, TanStack Router and Query, Zod, React Hook Form, Tailwind, Base UI) are the
same versions as the admin app: see the "Libraries" table in `apps/admin/AGENTS.md`. Only here:

| Library                            | Major | What changed from what most examples show                                                                                                                                           |
| ---------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TanStack Start                     | 1     | Server functions with `createServerFn`; one router and QueryClient per request on the server (`src/router.tsx`). Its skills ship in the package (`react-start`).                    |
| `@tanstack/react-router-ssr-query` | 1     | Dehydrates and hydrates the Query cache for SSR (`setupRouterSsrQueryIntegration({ router, queryClient })` in `src/router.tsx`, which also wraps the app in `QueryClientProvider`). |

Official docs: [TanStack Start](https://tanstack.com/start/latest/docs/framework/react/overview).

## UI

Build every screen from its artboard on the [Design canvas](https://claude.ai/code/artifact/bb41dc4c-70cd-4f0d-9a54-917e88ee938c) and from the root
`DESIGN.md`. Every colour, font size, weight, space, radius and shadow is a token: no hex values,
no arbitrary Tailwind values (`p-[13px]`), no one-off font sizes. If the artboard shows something
`DESIGN.md` doesn't cover, ask. The storefront is light only and phones first. Components come from
`@solid-tech/ui` (`packages/ui/AGENTS.md`).
Before the PR: take phone and laptop screenshots, then do the details pass with the
`make-interfaces-feel-better` and `unslop-ui` skills (`.agents/skills/README.md`).

## Commands (from the repo root)

```bash
pnpm dev:storefront                                 # http://localhost:3000, /api -> localhost:8080
API_URL=http://localhost:8081 pnpm dev:storefront   # if the API runs on another port
pnpm --filter @solid-tech/storefront check          # format + lint + type check (Vite+)
pnpm --filter @solid-tech/storefront build          # client + server bundles in dist/
```
