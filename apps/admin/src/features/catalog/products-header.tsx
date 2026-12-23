import type { ReactNode, Ref } from "react";
import { PageTab } from "@/components/page-tab";
import { useStaffSession } from "@/lib/staff-session";

// Shared Products / Categories header + underline page tabs (Key Screens #22 & #59).
export function ProductsHeader({
  titleRef,
  productsCount,
  categoriesCount,
  actions,
}: {
  /** For moving the focus here when what had it goes away. */
  titleRef?: Ref<HTMLHeadingElement>;
  productsCount?: number;
  categoriesCount?: number;
  actions?: ReactNode;
}) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 md:min-h-control-md">
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="type-page-title text-balance text-ink outline-none"
        >
          Products
        </h1>
        {/* `contents` on phones, where the action floats: an empty box would still take a gap. */}
        {actions && <div className="contents md:flex md:flex-wrap md:gap-2">{actions}</div>}
      </div>

      {isAdmin && (
        <nav
          aria-label="Products pages"
          className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
        >
          <PageTab to="/products" label="Products" count={productsCount} exact />
          <PageTab to="/products/categories" label="Categories" count={categoriesCount} />
        </nav>
      )}
    </header>
  );
}
