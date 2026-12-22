import type { StockMovementReason } from "@solid-tech/api-client";
import type { Badge } from "@solid-tech/ui/components/badge";
import type { ComponentProps } from "react";
import { formatCount } from "@/lib/format";

type BadgeTone = ComponentProps<typeof Badge>["tone"];

export const movementReasons: Record<StockMovementReason, { label: string; tone: BadgeTone }> = {
  received: { label: "Received", tone: "brand" },
  sale: { label: "Sale", tone: "neutral" },
  sale_cancelled: { label: "Sale cancelled", tone: "neutral" },
  return_restock: { label: "Return restocked", tone: "neutral" },
  warranty_replacement: { label: "Warranty replacement", tone: "neutral" },
  damaged: { label: "Damaged", tone: "danger" },
  gift: { label: "Gift", tone: "neutral" },
  count_correction: { label: "Count correction", tone: "neutral" },
};

/** A stock change with its sign: "+10", or "−1" with a real minus. */
export function formatChange(change: number): string {
  return change < 0 ? `−${formatCount(-change)}` : `+${formatCount(change)}`;
}
