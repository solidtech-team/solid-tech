// The rules of DESIGN.md "Keeping things apart" that can be measured on a rendered page.

/**
 * Runs in the page (the script sends its source there), so it can't use anything outside itself.
 * Returns the number of tables it measured and one line per mistake.
 */
export function measureSpacing() {
  const MIN_COLUMN_GAP = 32
  const MIN_PRICE_GAP = 8
  // Letters end between pixels.
  const TOLERANCE = 0.5

  const problems = new Set()
  const round = (pixels) => Math.round(pixels * 10) / 10
  const short = (text) => {
    const trimmed = text.replace(/\s+/g, " ").trim()
    return `"${trimmed.length > 30 ? `${trimmed.slice(0, 29)}…` : trimmed}"`
  }

  /** Left and right edge of the letters and pictures in `root`, or null when it shows none. */
  const inkOf = (root) => {
    let left = Infinity
    let right = -Infinity
    const add = (box, from) => {
      let boxLeft = box.left
      let boxRight = box.right
      // Letters cut off by "…" end where the box around them does.
      for (let node = from; ; node = node.parentElement) {
        if (getComputedStyle(node).overflowX !== "visible") {
          const clip = node.getBoundingClientRect()
          boxLeft = Math.max(boxLeft, clip.left)
          boxRight = Math.min(boxRight, clip.right)
        }
        if (node === root) break
      }
      if (boxRight - boxLeft <= 0) return
      left = Math.min(left, boxLeft)
      right = Math.max(right, boxRight)
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      const node = walker.currentNode
      const element = node.nodeType === Node.TEXT_NODE ? node.parentElement : node
      if (element.closest(".sr-only") || !element.checkVisibility()) continue
      if (node.nodeType === Node.TEXT_NODE) {
        if (!node.data.trim()) continue
        const range = document.createRange()
        range.selectNodeContents(node)
        for (const box of range.getClientRects()) add(box, element)
      } else if (element.matches("svg, img, input, select, textarea, [data-slot=badge]")) {
        add(element.getBoundingClientRect(), element)
      }
    }
    return left < right ? { left, right } : null
  }

  /** The words a cell shows, without what `ignored` matches. */
  const wordsOf = (cell, ignored) => {
    const copy = cell.cloneNode(true)
    for (const element of copy.querySelectorAll(`.sr-only, ${ignored}`)) element.remove()
    return copy.textContent.trim()
  }

  const alignmentOf = (cell) =>
    getComputedStyle(cell).textAlign.replace("start", "left").replace("end", "right")

  const isNumberCell = (cell) =>
    cell.hasAttribute("data-numeric") ||
    (alignmentOf(cell) === "right" &&
      /^[\d\s.,$៛¥%+−–-]*\d[\d\s.,$៛¥%+−–-]*$/.test(wordsOf(cell, "[data-slot=badge], button")))

  const checkTable = (table) => {
    const rows = [...table.rows].map((row) =>
      [...row.cells].filter((cell) => cell.checkVisibility()),
    )
    const [headers = []] = rows
    const body = rows.slice(1).filter((cells) => cells.length === headers.length)
    const nameOf = (index) => short(headers[index].textContent || `column ${index + 1}`)

    const room = table.parentElement.clientWidth
    const width = table.getBoundingClientRect().width
    if (width > room + TOLERANCE)
      problems.add(`the table is ${round(width - room)}px wider than its container`)

    for (const cells of [headers, ...body]) {
      const shown = cells.map(inkOf)
      let previous = -1
      shown.forEach((ink, index) => {
        if (!ink) return
        if (previous >= 0) {
          const gap = ink.left - shown[previous].right
          if (gap < MIN_COLUMN_GAP - TOLERANCE)
            problems.add(
              `${short(cells[previous].textContent)} and ${short(cells[index].textContent)} are ${round(gap)}px apart (${MIN_COLUMN_GAP}px or more between columns)`,
            )
        }
        previous = index
      })
    }

    let lastNumber = -1
    headers.forEach((header, index) => {
      const cells = body.map((row) => row[index])
      if (cells.some(isNumberCell)) lastNumber = index
      // A column with only buttons may come last.
      else if (lastNumber >= 0 && cells.some((cell) => wordsOf(cell, "button")))
        problems.add(
          `the text column ${nameOf(index)} comes after the number column ${nameOf(lastNumber)}`,
        )

      if (!inkOf(header)) return
      const other = cells.find((cell) => inkOf(cell) && alignmentOf(cell) !== alignmentOf(header))
      if (other)
        problems.add(
          `the header ${nameOf(index)} is aligned ${alignmentOf(header)}, its cells ${alignmentOf(other)}`,
        )
    })
  }

  // A sample that shows a mistake on purpose says so with data-design-check-ignore.
  const tables = [...document.querySelectorAll("table")].filter(
    (table) => table.checkVisibility() && !table.closest("[data-design-check-ignore]"),
  )
  tables.forEach(checkTable)

  for (const price of document.querySelectorAll("[data-slot=price]")) {
    if (!price.checkVisibility()) continue
    const parts = [...price.querySelectorAll("*")]
      .filter((part) => part.childElementCount === 0)
      .map(inkOf)
      .filter(Boolean)
    parts.slice(1).forEach((part, index) => {
      const gap = part.left - parts[index].right
      if (gap < MIN_PRICE_GAP - TOLERANCE)
        problems.add(
          `the parts of ${short(price.querySelector(".sr-only")?.textContent ?? price.textContent)} are ${round(gap)}px apart (${MIN_PRICE_GAP}px or more in a Price)`,
        )
    })
  }

  const pageOverflow = document.documentElement.scrollWidth - document.documentElement.clientWidth
  if (pageOverflow > 0) problems.add(`the page scrolls sideways by ${pageOverflow}px`)

  return { tables: tables.length, problems: [...problems] }
}
