// Formatting helpers matching DESIGN.md ("Money", "Voice", "Stock badge").

/**
 * Formats a server USD decimal string: whole dollars without decimals ("$45"),
 * anything else with two decimals ("$5.50"). Never uses floating-point arithmetic.
 */
export function formatUsd(amount: string): string {
  const trimmed = amount.trim();
  const [wholePart = "0", fracPart = ""] = trimmed.split(".");
  const paddedFrac = fracPart.padEnd(2, "0").slice(0, 2);
  const formattedWhole = wholePart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (paddedFrac === "00") {
    return `$${formattedWhole}`;
  }
  return `$${formattedWhole}.${paddedFrac}`;
}

/** Formats warranty days in calm, plain Solid Tech voice (DESIGN.md "Voice"). */
export function formatWarranty(days: number): string {
  if (days <= 0) return "No warranty";
  if (days % 365 === 0) {
    const years = days / 365;
    return `Warranty ${years} ${years === 1 ? "year" : "years"} from the day you buy`;
  }
  if (days % 30 === 0) {
    const months = days / 30;
    return `Warranty ${months} ${months === 1 ? "month" : "months"} from the day you buy`;
  }
  if (days % 7 === 0) {
    const weeks = days / 7;
    return `Warranty ${weeks} ${weeks === 1 ? "week" : "weeks"} from the day you buy`;
  }
  return `Warranty ${days} ${days === 1 ? "day" : "days"} from the day you buy`;
}

export interface StockBadgeState {
  tone: "success" | "warning" | "danger";
  label: string;
}

/** DESIGN.md "Stock badge": "In stock" from 6 up, "N left" for 1 to 5, "Out of stock" at 0. */
export function stockBadgeState(availableStock: number): StockBadgeState {
  if (availableStock >= 6) return { tone: "success", label: "In stock" };
  if (availableStock > 0) return { tone: "warning", label: `${availableStock} left` };
  return { tone: "danger", label: "Out of stock" };
}

export interface ProductStockLineState {
  tone: "success" | "warning" | "danger";
  label: string;
  shortLabel: string;
}

/**
 * Product page stock line (DESIGN.md "Stock badge", docs/design/storefront-pos-redesign.md):
 * - Full line right above Add to cart: "In stock", "3 left in Ice Blue, Reaper",
 *   "Out of stock in Gray Orange, Reaper".
 * - Short line under the price in the phone pinned bar: "In stock", "3 left", "Out of stock".
 */
export function formatProductStockLine(
  availableStock: number,
  variantLabel: string | null,
): ProductStockLineState {
  const base = stockBadgeState(availableStock);
  if (availableStock >= 6 || !variantLabel) {
    return { tone: base.tone, label: base.label, shortLabel: base.label };
  }
  return {
    tone: base.tone,
    label: `${base.label} in ${variantLabel}`,
    shortLabel: base.label,
  };
}
