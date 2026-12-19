import type { ChinaPlatform, ProductVariantSummary } from "@solid-tech/api-client";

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

export function formatVariantChoice(variant: ProductVariantSummary, totalVariants: number): string {
  const base = totalVariants === 1 ? "Default variant" : `Variant #${variant.id}`;
  return `${base} ($${variant.price})`;
}

export function isHttpUrl(url: string): boolean {
  return /^https?:\/\/\S+$/i.test(url.trim());
}
