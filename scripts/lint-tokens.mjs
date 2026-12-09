#!/usr/bin/env node
// Fails when UI code uses a value that isn't a DESIGN.md token: an arbitrary Tailwind value
// (`p-[13px]`, `bg-[#3c67ac]`), a colour literal, a Tailwind default colour (`text-gray-500`),
// a Tailwind text size instead of a `type-*` style, or a spacing step that isn't a token.
//
// Checked: apps/*/src and packages/ui/src. The shadcn primitives in packages/ui/src/components
// are styled once, by hand, against DESIGN.md, so they only get the colour checks.
// A line that really needs an exception ends with `// lint-tokens-ignore: <reason>`.
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const roots = ["apps/admin/src", "apps/storefront/src", "packages/ui/src"]
const primitives = "packages/ui/src/components/"
const skip = [/routeTree\.gen\.ts$/, /packages\/ui\/src\/styles\/tokens\.css$/]

// Our spacing tokens are space-1 ... space-16, the same steps as Tailwind's 4px scale.
const spaceSteps = new Set(["0", "px", "1", "2", "3", "4", "5", "6", "8", "10", "12", "16"])
const palette =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black"

const rules = [
  {
    name: "arbitrary value",
    all: false,
    // `x-[...]` not followed by `:` (that would be a variant like `data-[open]:`); values that
    // only read a CSS variable (`w-[var(--anchor-width)]`) are allowed.
    re: /(?<![\w-])-?[a-z][\w-]*-\[(?![^\]]*var\(--)[^\]\s]+\](?!:)/g,
    hint: "use a token (DESIGN.md), not an arbitrary value",
  },
  {
    name: "colour literal",
    all: true,
    re: /#[0-9a-fA-F]{3,8}\b(?![-\w])|\b(?:rgba?|hsla?|oklch|oklab)\(/g,
    hint: "use a colour token (bg-surface, text-ink, ...)",
  },
  {
    name: "Tailwind palette colour",
    all: true,
    re: new RegExp(
      `(?<![\\w-])(?:bg|text|border|ring|outline|fill|stroke|from|via|to|divide|decoration|placeholder|caret|accent|shadow)-(?:${palette})(?:-\\d{2,3})?(?:\\/\\d+)?(?![\\w-])`,
      "g",
    ),
    hint: "use a colour token (bg-surface, text-ink, ...)",
  },
  {
    name: "Tailwind text size",
    all: false,
    re: /(?<![\w-])text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\w-])/g,
    hint: "use a type style: type-body, type-label, type-title, ...",
  },
  {
    name: "spacing step",
    all: false,
    re: /(?<![\w-])-?(?:p|px|py|ps|pe|pt|pr|pb|pl|m|mx|my|ms|me|mt|mr|mb|ml|gap|gap-x|gap-y|space-x|space-y)-(\d+(?:\.\d+)?|px)(?![\w.-])/g,
    test: (m) => !spaceSteps.has(m[1]),
    hint: "spacing tokens are 0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 16",
  },
]

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else if (/\.(tsx?|css)$/.test(name)) yield path
  }
}

let problems = 0
for (const dir of roots) {
  for (const path of files(join(root, dir))) {
    const rel = relative(root, path)
    if (skip.some((re) => re.test(rel))) continue
    const isPrimitive = rel.startsWith(primitives)
    readFileSync(path, "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (line.includes("lint-tokens-ignore")) return
        for (const rule of rules) {
          if (isPrimitive && !rule.all) continue
          for (const m of line.matchAll(rule.re)) {
            if (rule.test && !rule.test(m)) continue
            console.error(`${rel}:${i + 1}  ${rule.name}: "${m[0]}"  (${rule.hint})`)
            problems++
          }
        }
      })
  }
}

if (problems) {
  console.error(`\n${problems} value(s) outside the design tokens. See DESIGN.md.`)
  process.exit(1)
}
console.log("UI code uses design tokens only")
