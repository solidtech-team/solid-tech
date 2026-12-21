import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Shared Settings / Staff header + underline page tabs (DESIGN.md "Screen patterns > Tabs").
export function SettingsHeader({
  subtitle,
  staffCount,
  actions,
}: {
  subtitle: string;
  staffCount?: number;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="type-page-title text-balance text-ink">Settings</h1>
          <p className="type-body-sm text-pretty text-ink-muted">{subtitle}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>

      <nav
        aria-label="Settings pages"
        className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
      >
        <SettingsTab to="/settings" label="Store rules" exact />
        <SettingsTab to="/staff" label="Staff" count={staffCount} />
      </nav>
    </header>
  );
}

function SettingsTab({
  to,
  label,
  count,
  exact,
}: {
  to: "/settings" | "/staff";
  label: string;
  count?: number;
  exact?: boolean;
}) {
  return (
    <Link
      to={to}
      activeOptions={exact ? { exact: true } : undefined}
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
