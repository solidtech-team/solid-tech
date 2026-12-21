import type { ChinaPlatform, ProductLink, ProductVariantSummary } from "@solid-tech/api-client";
import { formatShopDate } from "@/lib/phnom-penh-time";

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

export function formatLinkCaption(
  link: ProductLink,
  variantLabel: string | null,
  now: Date = new Date(),
): string {
  const scope = variantLabel != null ? `${variantLabel} only` : "All variants";
  if (link.isCurrent) {
    return `${scope} · added by ${link.createdByName} on ${formatShopDate(link.createdAt, now)}`;
  }
  const who = link.replacedByName ?? link.createdByName;
  const date = formatShopDate(link.replacedAt ?? link.createdAt, now);
  return link.replacedReason
    ? `${scope} · replaced by ${who} on ${date}: ${link.replacedReason}`
    : `${scope} · replaced by ${who} on ${date}`;
}
