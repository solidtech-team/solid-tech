import type { ReactNode, Ref } from "react";
import { PageTab } from "@/components/page-tab";

// Shared Buying header + underline page tabs (DESIGN.md "Screen patterns > Tabs").
export function BuyingHeader({
  titleRef,
  ordersCount,
  batchesCount,
  topupsCount,
  actions,
}: {
  /** For moving the focus here when what had it goes away. */
  titleRef?: Ref<HTMLHeadingElement>;
  ordersCount?: number;
  batchesCount?: number;
  topupsCount?: number;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 md:min-h-control-md">
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="type-page-title text-balance text-ink outline-none"
        >
          Buying
        </h1>
        {/* `contents` on phones, where the action floats: an empty box would still take a gap. */}
        {actions && <div className="contents md:flex md:flex-wrap md:gap-2">{actions}</div>}
      </div>

      <nav
        aria-label="Buying pages"
        className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
      >
        <PageTab to="/buying/orders" label="China orders" count={ordersCount} />
        <PageTab to="/buying/batches" label="Batches" count={batchesCount} />
        <PageTab to="/buying/top-ups" label="CNY top-ups" count={topupsCount} />
      </nav>
    </header>
  );
}
