const PHNOM_PENH_TIME_ZONE = "Asia/Phnom_Penh";

const phnomPenhDateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: PHNOM_PENH_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

function datePartsInPhnomPenh(date: Date): { day: string; month: string; year: string } {
  const parts = phnomPenhDateParts.formatToParts(date);
  return {
    day: parts.find((part) => part.type === "day")?.value ?? "",
    month: parts.find((part) => part.type === "month")?.value ?? "",
    year: parts.find((part) => part.type === "year")?.value ?? "",
  };
}

/** "1 Dec", with the year only when it isn't this one, on the shop's clock. */
export function formatShopDate(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const target = datePartsInPhnomPenh(date);
  const current = datePartsInPhnomPenh(now);
  return target.year === current.year
    ? `${target.day} ${target.month}`
    : `${target.day} ${target.month} ${target.year}`;
}

const shopTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: PHNOM_PENH_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
});

/** "Today 13:05" or "1 Dec 16:30", on the shop's clock. */
export function formatShopDateTime(iso: string, now: Date = new Date()): string {
  const day = formatShopDate(iso, now);
  if (!day) return "";
  const isToday = day === formatShopDate(now.toISOString(), now);
  return `${isToday ? "Today" : day} ${shopTime.format(new Date(iso))}`;
}
