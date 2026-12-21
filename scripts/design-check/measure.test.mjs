// Each rule has to find its mistake, or a green check means nothing.
import assert from "node:assert/strict"
import { after, before, test } from "node:test"
import { launchBrowser } from "./browser.mjs"
import { measureSpacing } from "./measure.mjs"

let browser
let page

before(async () => {
  browser = await launchBrowser()
  page = await browser.newPage(800)
})
after(() => browser.close())

async function problemsIn(body) {
  const html = `<!doctype html><style>
    body { margin: 0; font: 14px sans-serif } table { border-collapse: collapse; width: 100% }
    th, td { padding: 8px 16px; text-align: left; white-space: nowrap } .n { text-align: right }
  </style>${body}`
  await page.open(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  return (await page.evaluate(`(${measureSpacing})()`)).problems
}

const table = (rows, style = "") => `<div><table style="${style}">${rows}</table></div>`

test("passes text first, numbers last, and a column of buttons after them", async () => {
  const problems = await problemsIn(
    table(`<tr><th>Product</th><th class="n">On hand</th><th class="n">Price</th><th></th></tr>
      <tr><td>Mouse</td><td class="n"><b data-slot="badge">Low stock</b> 4</td>
      <td class="n">$29.00</td><td><button>Edit</button></td></tr>`) +
      `<span data-slot="price"><i>From</i><b style="margin-left: 8px">$29.00</b></span>`,
  )
  assert.deepEqual(problems, [])
})

test("finds a note right after a number, as in the first movements table", async () => {
  const problems = await problemsIn(
    table(`<tr><th>When</th><th class="n">Stock after</th><th>Note</th></tr>
      <tr><td>21 Dec</td><td class="n" style="padding-right: 12px">22</td>
      <td style="padding-left: 12px">1 missing</td></tr>`),
  )
  assert.deepEqual(problems, [
    `"22" and "1 missing" are 24px apart (32px or more between columns)`,
    `the text column "Note" comes after the number column "Stock after"`,
  ])
})

test("finds a table wider than its container", async () => {
  const problems = await problemsIn(
    `<div style="overflow: clip">${table("<tr><th>A</th></tr><tr><td>1</td></tr>", "width: 900px")}</div>`,
  )
  assert.deepEqual(problems, ["the table is 100px wider than its container"])
})

test("finds a header aligned differently from its cells", async () => {
  const problems = await problemsIn(
    table(`<tr><th>A</th><th>Price</th></tr><tr><td>Mouse</td><td class="n">$1.00</td></tr>`),
  )
  assert.deepEqual(problems, [`the header "Price" is aligned left, its cells right`])
})

test("finds a word against its amount in a price", async () => {
  const problems = await problemsIn(
    `<h1></h1><span data-slot="price"><i>From</i><b style="margin-left: 3px">$29.00</b></span>`,
  )
  assert.equal(problems.length, 1)
  assert.match(problems[0], /^the parts of "From\$29\.00" are [\d.]+px apart/)
})
