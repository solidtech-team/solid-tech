import type { BatchStatus, FeeBasis } from "@solid-tech/api-client";

export const FEE_BASIS_OPTIONS: ReadonlyArray<{ value: FeeBasis; label: string }> = [
  { value: "weight", label: "Weight" },
  { value: "volume", label: "Volume" },
];

export function formatFeeBasis(feeBasis: FeeBasis): string {
  return feeBasis === "weight" ? "Weight" : "Volume";
}

export function formatFeeBasisPhrase(feeBasis: FeeBasis): string {
  return feeBasis === "weight" ? "By weight" : "By volume";
}

// DESIGN.md "Components > Receiving statuses":
// Collecting (neutral), Sent (brand), Needs costs (warning), Costed (success).
export function formatBatchStatus(status: BatchStatus): string {
  switch (status) {
    case "collecting":
      return "Collecting";
    case "sent":
      return "Sent";
    case "receiving":
      return "Needs costs";
    case "costed":
      return "Costed";
  }
}

export function batchStatusTone(status: BatchStatus): "neutral" | "brand" | "warning" | "success" {
  switch (status) {
    case "collecting":
      return "neutral";
    case "sent":
      return "brand";
    case "receiving":
      return "warning";
    case "costed":
      return "success";
  }
}

const phnomPenhIsoFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Phnom_Penh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's YYYY-MM-DD in Asia/Phnom_Penh, used as default date for Mark sent. */
export function todayPhnomPenhIso(): string {
  return phnomPenhIsoFormatter.format(new Date());
}

/** Validates an optional positive weight input with up to 3 decimals (kg). */
export const WEIGHT_KG_PATTERN = /^\d{1,7}(\.\d{1,3})?$/;

export function isPositiveWeightInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return true;
  if (!WEIGHT_KG_PATTERN.test(trimmed)) return false;
  return Number(trimmed) > 0;
}
