const withCommas = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ",");

/** 1234 -> "1,234" (DESIGN.md "Money"). */
export function formatCount(count: number): string {
  return withCommas(String(count));
}

/** The API's decimal string as shown on screen: "1234.00" -> "$1,234.00". Never a number. */
export function formatUsd(amount: string): string {
  const [dollars, cents] = amount.split(".");
  return `$${withCommas(dollars)}${cents ? `.${cents}` : ""}`;
}

/** The API's decimal string as shown on screen: "1234.00" -> "¥1,234.00". Never a number. */
export function formatCny(amount: string): string {
  const [yuan, fen] = amount.split(".");
  return `¥${withCommas(yuan)}${fen ? `.${fen}` : ""}`;
}

/** The API's whole riel as shown on screen: "61800" -> "61,800៛". Never a number. */
export function formatKhr(amount: string): string {
  return `${withCommas(amount)}៛`;
}
