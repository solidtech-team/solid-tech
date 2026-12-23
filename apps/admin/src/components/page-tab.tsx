import { Link, type LinkComponentProps } from "@tanstack/react-router";
import { formatCount } from "@/lib/format";
import { cn } from "@/lib/utils";

// DESIGN.md "Screen patterns > Tabs": page tabs are links, with aria-current from the router.
export function PageTab({
  to,
  label,
  count,
  countMeaning,
  exact,
}: {
  to: LinkComponentProps["to"];
  label: string;
  count?: number;
  /** What the count is, when it isn't the total, such as "in the last 7 days". */
  countMeaning?: string;
  /** Only this path, not the pages under it. Still this tab on page 2 or during a search. */
  exact?: boolean;
}) {
  return (
    <Link
      to={to}
      activeOptions={exact ? { exact: true, includeSearch: false } : undefined}
      aria-label={
        count !== undefined && countMeaning
          ? `${label}, ${formatCount(count)} ${countMeaning}`
          : undefined
      }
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
