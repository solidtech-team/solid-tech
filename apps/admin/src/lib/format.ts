const withCommas = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, ",");

/** 1234 -> "1,234" (DESIGN.md "Money"). */
export function formatCount(count: number): string {
  return withCommas(String(count));
}

/** The API's decimal string as shown on screen: "1234.00" -> "$1,234.00". Never a number. */
export function formatUsd(amount: string): string {
  const negative = amount.startsWith("-");
  const [dollars, cents] = (negative ? amount.slice(1) : amount).split(".");
  return `${negative ? "-" : ""}$${withCommas(dollars)}${cents ? `.${cents}` : ""}`;
}

/** The API's decimal string as shown on screen: "1234.00" -> "¥1,234.00". Never a number. */
export function formatCny(amount: string): string {
  const negative = amount.startsWith("-");
  const [yuan, fen] = (negative ? amount.slice(1) : amount).split(".");
  return `${negative ? "-" : ""}¥${withCommas(yuan)}${fen ? `.${fen}` : ""}`;
}
