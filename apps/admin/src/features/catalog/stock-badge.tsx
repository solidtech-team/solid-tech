import { Badge } from "@solid-tech/ui/components/badge";

/** Why a number of units needs a look; nothing when there are enough. */
export function StockBadge({ isActive, quantity }: { isActive: boolean; quantity: number }) {
  if (!isActive) return <Badge tone="neutral">Archived</Badge>;
  if (quantity === 0) return <Badge tone="danger">Out of stock</Badge>;
  if (quantity <= 5) return <Badge tone="warning">Low stock</Badge>;
  return null;
}
