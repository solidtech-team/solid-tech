import { useListManualStockChanges } from "@solid-tech/api-client";
import type { ReactNode, Ref } from "react";
import { PageTab } from "@/components/page-tab";
import { useStaffSession } from "@/lib/staff-session";

/** The Stock pages' title, with tabs for admins, who also see the manual changes. */
export function StockHeader({
  titleRef,
  children,
}: {
  /** For moving the focus here when what had it goes away. */
  titleRef?: Ref<HTMLHeadingElement>;
  /** What is shown, beside the title. */
  children?: ReactNode;
}) {
  const { role } = useStaffSession();
  // Manual changes should be rare, so admins look at each one (business-flow, Stock ledger).
  const recentCount = useListManualStockChanges(
    { page: 0, size: 1 },
    { query: { enabled: role === "admin" } },
  ).data?.recentCount;
  return (
    <header className="flex flex-col gap-4">
      {/* Beside the title, so the list doesn't move when a filter turns on. */}
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 md:min-h-control-md md:content-center">
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="type-page-title text-balance text-ink outline-none"
        >
          Stock
        </h1>
        {children}
      </div>
      {role === "admin" && (
        <nav
          aria-label="Stock pages"
          className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
        >
          <PageTab to="/stock" label="Stock" exact />
          {/* The last tab, so nothing moves when its count arrives; none while there are none. */}
          <PageTab
            to="/stock/manual-changes"
            label="Manual changes"
            count={recentCount || undefined}
            countMeaning="in the last 7 days"
          />
        </nav>
      )}
    </header>
  );
}
