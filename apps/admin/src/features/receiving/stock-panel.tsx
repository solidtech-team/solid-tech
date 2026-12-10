import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useStaffSession } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

// Shared Stock page header + panel with underline tabs (Key Screens #25 & #61).
export function StockShell({
  subtitle,
  suppliersCount,
  footerNote,
  children,
}: {
  subtitle: string;
  suppliersCount?: number;
  footerNote?: string;
  children: ReactNode;
}) {
  const { role } = useStaffSession();
  const isAdmin = role === "admin";

  return (
    <div className="flex max-w-content-max flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="type-headline text-balance text-ink">Stock</h1>
          <p className="type-body-sm text-pretty text-ink-muted">{subtitle}</p>
        </div>
      </header>

      <Card className="overflow-hidden">
        <nav
          aria-label="Stock sections"
          className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line px-5"
        >
          <StockTab to="/stock" label="Variants" exact />
          <StockTab to="/receipts" label="Arrivals" />
          {isAdmin && <StockTab to="/stock/suppliers" label="Suppliers" count={suppliersCount} />}
        </nav>

        {children}

        {footerNote && (
          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">{footerNote}</p>
          </CardFooter>
        )}
      </Card>
    </div>
  );
}

function StockTab({
  to,
  label,
  count,
  exact,
}: {
  to: "/stock" | "/receipts" | "/stock/suppliers";
  label: string;
  count?: number;
  exact?: boolean;
}) {
  return (
    <Link
      to={to}
      activeOptions={exact ? { exact: true } : undefined}
      className={cn(
        "relative inline-flex h-tap-target shrink-0 items-center gap-1 border-b-2 px-3 type-label no-underline transition-control",
      )}
      activeProps={{
        className: "border-primary text-ink",
      }}
      inactiveProps={{
        className: "border-transparent text-ink-muted hover:text-ink",
      }}
    >
      <span>{label}</span>
      {count !== undefined && (
        <span className="font-normal text-ink-muted tabular-nums">{count}</span>
      )}
    </Link>
  );
}
