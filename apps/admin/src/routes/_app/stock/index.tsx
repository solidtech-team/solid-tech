import { createFileRoute } from "@tanstack/react-router";
import { StockShell } from "@/features/receiving/stock-panel";

// Thin route: the Stock variants list screen arrives in INV-1.
export const Route = createFileRoute("/_app/stock/")({
  component: StockIndexRoute,
});

function StockIndexRoute() {
  return (
    <StockShell subtitle="Stock levels and history arrive in a later card.">
      <div className="px-5 py-8 type-body-sm text-ink-muted">
        Variant stock counts arrive in INV-1.
      </div>
    </StockShell>
  );
}
