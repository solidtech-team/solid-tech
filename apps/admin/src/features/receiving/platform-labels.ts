import type { ChinaPlatform, ProductLink, ProductVariantSummary } from "@solid-tech/api-client";

const PHNOM_PENH_TIME_ZONE = "Asia/Phnom_Penh";

const phnomPenhDateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: PHNOM_PENH_TIME_ZONE,
  day: "numeric",
  month: "short",
  year: "numeric",
});

export const CHINA_PLATFORM_OPTIONS: ReadonlyArray<{ value: ChinaPlatform; label: string }> = [
  { value: "pinduoduo", label: "Pinduoduo" },
  { value: "taobao", label: "Taobao" },
  { value: "alibaba_1688", label: "1688" },
];

export function formatChinaPlatform(platform: ChinaPlatform): string {
  switch (platform) {
    case "pinduoduo":
      return "Pinduoduo";
    case "taobao":
      return "Taobao";
    case "alibaba_1688":
      return "1688";
  }
}

export function formatVariantChoice(variant: ProductVariantSummary): string {
  const optionLabel = variant.optionValues.map((sel) => sel.value).join(" / ");
  const base = optionLabel || "Default variant";
  return `${base} ($${variant.price})`;
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim());
}

export function formatDisplayUrl(url: string): string {
  return url.replace(/^https:\/\//i, "");
}

function datePartsInPhnomPenh(date: Date): { day: string; month: string; year: string } {
  const parts = phnomPenhDateParts.formatToParts(date);
  return {
    day: parts.find((part) => part.type === "day")?.value ?? "",
    month: parts.find((part) => part.type === "month")?.value ?? "",
    year: parts.find((part) => part.type === "year")?.value ?? "",
  };
}

export function formatLinkDate(iso: string, now: Date = new Date()): string {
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

export function formatLinkCaption(
  link: ProductLink,
  variantLabel: string | null,
  now: Date = new Date(),
): string {
  const scope = variantLabel != null ? `${variantLabel} only` : "All variants";
  if (link.isCurrent) {
    return `${scope} · added by ${link.createdByName} on ${formatLinkDate(link.createdAt, now)}`;
  }
  const who = link.replacedByName ?? link.createdByName;
  const date = formatLinkDate(link.replacedAt ?? link.createdAt, now);
  return link.replacedReason
    ? `${scope} · replaced by ${who} on ${date}: ${link.replacedReason}`
    : `${scope} · replaced by ${who} on ${date}`;
}
