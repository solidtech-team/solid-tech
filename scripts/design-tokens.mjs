#!/usr/bin/env node
// Writes the token block (YAML front matter) of DESIGN.md from docs/design/tokens.json,
// the Design System's own export. Never edit the front matter by hand: change the token in
// the Design System, copy its tokens.json to docs/design/, then run `pnpm design:tokens`.
//
//   node scripts/design-tokens.mjs           rewrite DESIGN.md
//   node scripts/design-tokens.mjs --check   exit 1 if DESIGN.md is out of date (CI)
import { readFileSync, writeFileSync } from "node:fs"
import { fileURLToPath } from "node:url"

const root = fileURLToPath(new URL("..", import.meta.url))
const tokens = JSON.parse(readFileSync(`${root}docs/design/tokens.json`, "utf8"))
const designPath = `${root}DESIGN.md`
const check = process.argv.includes("--check")

const q = (v) => JSON.stringify(String(v))
const ref = (v, prefix = "") => {
  const m = /^\{(.+)\}$/.exec(v)
  return m ? `{colors.${prefix}${m[1]}}` : v
}

// Colors: light values under their own names; the admin's dark values as dark-<name>,
// where they differ from light (references always get one).
const colorLines = []
for (const t of tokens.color.tokens) colorLines.push(`  ${t.name}: ${q(ref(t.value.light))}`)
for (const t of tokens.color.tokens) {
  // A reference ({primary}) points at the dark twin in dark, so it always gets one.
  if (t.value.dark !== t.value.light || /^\{/.test(t.value.dark)) colorLines.push(`  dark-${t.name}: ${q(ref(t.value.dark, "dark-"))}`)
}

// Typography: every style in Manrope; "Tabular figures" in a style's usage means tnum.
const family = tokens.type.families.sans.split(",")[0].trim()
const typeLines = []
for (const group of tokens.type.groups) {
  for (const s of group.styles) {
    typeLines.push(`  ${s.name}:`)
    typeLines.push(`    fontFamily: ${q(family)}`)
    typeLines.push(`    fontSize: ${s.fontSize}`)
    typeLines.push(`    fontWeight: ${s.fontWeight}`)
    typeLines.push(`    lineHeight: ${s.lineHeight}`)
    typeLines.push(`    letterSpacing: ${s.letterSpacing === "0" ? "0em" : s.letterSpacing}`)
    if (/tabular figures/i.test(s.usage)) typeLines.push(`    fontFeature: ${q('"tnum" 1')}`)
  }
}

// Radius: radius-md -> md. Spacing: space-4 -> 4 (the same steps as Tailwind's 4px scale),
// plus the fixed sizes (tap-target, control heights, top bar, content width).
const roundedLines = tokens.radius.tokens.map((t) => `  ${t.name.replace("radius-", "")}: ${t.value}`)
const spacingLines = [
  ...tokens.spacing.tokens.map((t) => `  ${q(t.name.replace("space-", ""))}: ${t.value}`),
  ...tokens.size.tokens.map((t) => `  ${t.name}: ${t.value}`),
]

// Components: the Design System's component CSS (docs/design/components.css) as tokens.
// Borders, shadows and states the format has no property for are in the Components prose.
const c = (name, props) => [
  `  ${name}:`,
  ...Object.entries(props).map(([k, v]) => `    ${k}: ${q(v)}`),
]
const componentLines = [
  ...c("button-primary", { backgroundColor: "{colors.primary}", textColor: "{colors.on-primary}", typography: "{typography.label}", rounded: "{rounded.md}", height: "{spacing.control-md}", padding: "0 {spacing.5}" }),
  ...c("button-primary-hover", { backgroundColor: "{colors.primary-hover}", textColor: "{colors.on-primary}" }),
  ...c("button-primary-pressed", { backgroundColor: "{colors.primary-pressed}", textColor: "{colors.on-primary}" }),
  ...c("button-secondary", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", typography: "{typography.label}", rounded: "{rounded.md}", height: "{spacing.control-md}" }),
  ...c("button-secondary-hover", { backgroundColor: "{colors.shelf}", textColor: "{colors.ink}" }),
  ...c("button-ghost", { backgroundColor: "transparent", textColor: "{colors.primary}", typography: "{typography.label}", rounded: "{rounded.md}", height: "{spacing.control-md}" }),
  ...c("button-ghost-hover", { backgroundColor: "{colors.primary-soft}", textColor: "{colors.primary}" }),
  ...c("button-danger", { backgroundColor: "{colors.danger}", textColor: "{colors.on-danger}", typography: "{typography.label}", rounded: "{rounded.md}", height: "{spacing.control-md}" }),
  ...c("button-disabled", { backgroundColor: "{colors.surface-sunken}", textColor: "{colors.ink-faint}" }),
  ...c("button-sm", { height: "{spacing.control-sm}", padding: "0 {spacing.3}" }),
  ...c("button-lg", { height: "{spacing.control-lg}", padding: "0 {spacing.6}", typography: "{typography.body}" }),
  ...c("chip", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", typography: "{typography.label}", rounded: "{rounded.md}", height: "{spacing.control-sm}", padding: "0 {spacing.3}" }),
  ...c("chip-selected", { backgroundColor: "{colors.primary-soft}", textColor: "{colors.primary}" }),
  ...c("badge-success", { backgroundColor: "{colors.success-soft}", textColor: "{colors.success}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("badge-warning", { backgroundColor: "{colors.warning-soft}", textColor: "{colors.warning}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("badge-danger", { backgroundColor: "{colors.danger-soft}", textColor: "{colors.danger}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("badge-brand", { backgroundColor: "{colors.primary-soft}", textColor: "{colors.primary}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("badge-neutral", { backgroundColor: "{colors.surface-sunken}", textColor: "{colors.ink-muted}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("badge-deal", { backgroundColor: "{colors.kraft}", textColor: "{colors.on-kraft}", typography: "{typography.caption}", rounded: "{rounded.sm}", height: "24px", padding: "0 {spacing.2}" }),
  ...c("input", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", typography: "{typography.body}", rounded: "{rounded.md}", height: "{spacing.control-md}", padding: "0 {spacing.3}" }),
  ...c("stat-card", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", rounded: "{rounded.lg}", padding: "{spacing.5}" }),
  ...c("sheet", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", rounded: "{rounded.lg}", padding: "{spacing.2} {spacing.4} {spacing.4}" }),
  ...c("topbar", { backgroundColor: "{colors.shelf-deep}", textColor: "{colors.ink}", height: "{spacing.topbar}", padding: "0 {spacing.2}" }),
  ...c("chargebar", { backgroundColor: "{colors.surface-raised}", textColor: "{colors.ink}", padding: "{spacing.3} {spacing.4}" }),
]

const frontMatter = [
  "---",
  "# Generated by scripts/design-tokens.mjs from docs/design/tokens.json. Do not edit by hand.",
  "version: alpha",
  `name: ${q(tokens.name)}`,
  `description: ${q("Stock and sales system for a tech accessories store in Phnom Penh: storefront, POS and admin. Direction C (logo blue + kraft), Manrope.")}`,
  "colors:",
  ...colorLines,
  "typography:",
  ...typeLines,
  "rounded:",
  ...roundedLines,
  "spacing:",
  ...spacingLines,
  "components:",
  ...componentLines,
  "---",
].join("\n")

// Shadows have no place in the format's token schema, so they go in a generated table
// in the Elevation section, between the markers.
const shadowTable = [
  "<!-- shadows:start (generated, do not edit) -->",
  "| Token | Light | Dark (admin) | Use |",
  "| --- | --- | --- | --- |",
  ...tokens.shadow.tokens.map((t) => `| \`${t.name}\` | \`${t.value.light}\` | \`${t.value.dark}\` | ${t.usage} |`),
  "<!-- shadows:end -->",
].join("\n")

const current = readFileSync(designPath, "utf8")
const body = current.replace(/^---\n[\s\S]*?\n---\n/, "")
const next = `${frontMatter}\n${body}`.replace(
  /<!-- shadows:start[\s\S]*?<!-- shadows:end -->/,
  shadowTable,
)

if (check) {
  if (next !== current) {
    console.error("DESIGN.md is out of date with docs/design/tokens.json. Run: pnpm design:tokens")
    process.exit(1)
  }
  console.log("DESIGN.md matches docs/design/tokens.json")
} else {
  writeFileSync(designPath, next)
  console.log("DESIGN.md tokens written from docs/design/tokens.json")
}
