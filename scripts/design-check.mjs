#!/usr/bin/env node
// Opens every admin screen in a headless Chrome at 375, 1024 and 1440px and fails when the
// spacing rules of DESIGN.md "Keeping things apart" are broken (scripts/design-check/measure.mjs).
// The screens run from apps/admin/dist on made-up data (scripts/design-check/answers.mjs), with
// no API. Run it with `pnpm design:check`, which builds the admin first.
//
// A route of its own comes from the route tree, so a new screen is checked from its first PR. A
// screen that asks the API for something answers.mjs doesn't know fails: add an answer for it.
import { readFileSync, statSync } from "node:fs"
import { createServer } from "node:http"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { answer } from "./design-check/answers.mjs"
import { launchBrowser } from "./design-check/browser.mjs"
import { measureSpacing } from "./design-check/measure.mjs"

const root = fileURLToPath(new URL("..", import.meta.url))
const dist = join(root, "apps/admin/dist")
const widths = [375, 1024, 1440]

// Every route in the tree, with 1 for each parameter, signed in as an admin.
const routeTree = readFileSync(join(root, "apps/admin/src/routeTree.gen.ts"), "utf8")
const fullPaths = /fullPaths:([^]*?)\n\s+fileRoutesByTo/.exec(routeTree)[1]
const routes = [...fullPaths.matchAll(/'([^']+)'/g)].map(([, path]) => ({
  path: path.replace(/\$\w+/g, "1").replace(/(.)\/$/, "$1"),
  as: "admin",
}))
const special = { "/login": "signed-out", "/change-password": "new-password" }
for (const route of routes) route.as = special[route.path] ?? route.as
// Screens a route shows in more than one way.
routes.push(
  { path: "/products?status=archived", as: "admin" },
  { path: "/products?q=mouse", as: "admin" },
  { path: "/products?q=mouse", as: "employee" },
  { path: "/products", as: "employee" },
  { path: "/products/categories?tab=archived", as: "admin" },
)

const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
}
const unknownAnswers = new Set()

const server = createServer((request, response) => {
  const url = new URL(request.url, "http://localhost")
  if (url.pathname.startsWith("/api/")) {
    const found =
      request.method === "GET" ? answer(url.pathname, request.headers["x-design-check-as"]) : undefined
    if (!found) unknownAnswers.add(`${request.method} ${url.pathname}`)
    const { status, body, problem } = found ?? { status: 404, problem: { status: 404, code: "NOT_FOUND" } }
    response.writeHead(status, {
      "Content-Type": problem ? "application/problem+json" : "application/json",
    })
    response.end(JSON.stringify(problem ?? body))
    return
  }
  const file = normalize(join(dist, url.pathname))
  const isFile = file.startsWith(dist) && statSync(file, { throwIfNoEntry: false })?.isFile()
  const served = isFile ? file : join(dist, "index.html")
  response.writeHead(isFile || extname(url.pathname) === "" ? 200 : 404, {
    "Content-Type": types[extname(served)] ?? "application/octet-stream",
  })
  response.end(isFile || extname(url.pathname) === "" ? readFileSync(served) : "")
})

if (!statSync(join(dist, "index.html"), { throwIfNoEntry: false })) {
  console.error("apps/admin/dist is missing: run `pnpm design:check`, which builds it.")
  process.exit(1)
}
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve))
const base = `http://127.0.0.1:${server.address().port}`
const browser = await launchBrowser()
const failures = []
let tables = 0

try {
  await Promise.all(
    widths.map(async (width) => {
      const page = await browser.newPage(width)
      for (const { path, as } of routes) {
        await page.setHeaders({ "x-design-check-as": as })
        await page.open(base + path)
        const result = await page.evaluate(`(${measureSpacing})()`)
        tables += result.tables
        for (const problem of result.problems)
          failures.push(`${path} as ${as}, ${width}px: ${problem}`)
      }
    }),
  )
} finally {
  await browser.close()
  server.close()
}

for (const request of unknownAnswers)
  failures.push(
    `${request}: the check has no made-up answer for it; add one to scripts/design-check/answers.mjs`,
  )
if (failures.length > 0) {
  console.error(`Design check: ${failures.length} problems\n\n${failures.sort().join("\n")}`)
  process.exit(1)
}
console.log(
  `Design check: ${routes.length} screens at ${widths.join(", ")}px, ${tables} tables, no spacing problems`,
)
