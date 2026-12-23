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
          <PageTab to="/stock/manual-changes" label="Manual changes" />
        </nav>
      )}
    </header>
  );
}
