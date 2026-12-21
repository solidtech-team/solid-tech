import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

// Shared Products / Categories header + underline page tabs (Key Screens #22 & #59).
export function ProductsHeader({
  subtitle,
  productsCount,
  categoriesCount,
  actions,
}: {
  subtitle?: string;
  productsCount?: number;
  categoriesCount?: number;
  actions?: ReactNode;
}) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";

  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="type-page-title text-balance text-ink">Products</h1>
          {subtitle && <p className="type-body-sm text-pretty text-ink-muted">{subtitle}</p>}
        </div>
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

function PageTab({
  to,
  label,
  count,
  exact,
}: {
  to: "/products" | "/products/categories";
  label: string;
  count?: number;
  exact?: boolean;
}) {
  return (
    <Link
      to={to}
      // Still this tab on page 2 or during a search.
      activeOptions={exact ? { exact: true, includeSearch: false } : undefined}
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
        <span className="font-medium text-ink-muted tabular-nums">{count}</span>
      )}
    </Link>
  );
}
