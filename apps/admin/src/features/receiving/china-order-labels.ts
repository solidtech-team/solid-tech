import type { ChinaOrderStatus } from "@solid-tech/api-client";

const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatChinaOrderDate(isoDate: string): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return isoDate;
  return dateFormatter.format(new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])));
}

export function formatChinaOrderStatus(status: ChinaOrderStatus): string {
  switch (status) {
    case "ordered":
      return "Ordered";
    case "arrived":
      return "Arrived";
    case "cancelled":
      return "Cancelled";
  }
}

export function chinaOrderStatusTone(status: ChinaOrderStatus): "brand" | "success" | "danger" {
  switch (status) {
    case "ordered":
      return "brand";
    case "arrived":
      return "success";
    case "cancelled":
      return "danger";
  }
}

/** Parses a positive integer route segment (rejects "abc", "0", "-1", "1.5"). */
export function parsePositiveIntId(raw: string): number {
  return /^[1-9]\d*$/.test(raw) ? Number(raw) : Number.NaN;
}
