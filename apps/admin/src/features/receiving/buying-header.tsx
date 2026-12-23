import { Link } from "@tanstack/react-router";
import type { ReactNode, Ref } from "react";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

// Shared Buying header + underline page tabs (DESIGN.md "Screen patterns > Tabs").
// Batches (RCV-6) plug into this tab bar next.
export function BuyingHeader({
  titleRef,
  ordersCount,
  topupsCount,
  actions,
}: {
  /** For moving the focus here when what had it goes away. */
  titleRef?: Ref<HTMLHeadingElement>;
  ordersCount?: number;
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
        <BuyingTab to="/buying/orders" label="China orders" count={ordersCount} />
        <BuyingTab to="/buying/top-ups" label="CNY top-ups" count={topupsCount} />
      </nav>
    </header>
  );
}

function BuyingTab({
  to,
  label,
  count,
}: {
  to: "/buying/orders" | "/buying/top-ups";
  label: string;
  count?: number;
}) {
  return (
    <Link
      to={to}
      className={cn(
        "relative inline-flex h-tap-target shrink-0 items-center gap-1 px-3 type-label whitespace-nowrap no-underline transition-control",
        "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-primary after:transition-opacity",
      )}
      activeProps={{
        className: "text-ink after:opacity-100",
      }}
      inactiveProps={{
        className: "text-ink-muted hover:text-ink after:opacity-0",
      }}
    >
      <span>{label}</span>
      {count !== undefined && (
        <span className="font-medium text-ink-muted tabular-nums">{formatCount(count)}</span>
      )}
    </Link>
  );
}
