import type { ReactNode, Ref } from "react";
import { PageTab } from "@/components/page-tab";

// Shared Settings / Staff / Forwarders header + underline page tabs (DESIGN.md "Screen patterns > Tabs").
export function SettingsHeader({
  staffCount,
  forwardersCount,
  actions,
  titleRef,
}: {
  staffCount?: number;
  forwardersCount?: number;
  actions?: ReactNode;
  /** For moving the focus to the title when the control that had it goes away. */
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <header className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4 md:min-h-control-md">
        <h1
          ref={titleRef}
          tabIndex={-1}
          className="type-page-title text-balance text-ink outline-none"
        >
          Settings
        </h1>
        {/* `contents` on phones, where the action floats: an empty box would still take a gap. */}
        {actions && <div className="contents md:flex md:flex-wrap md:gap-2">{actions}</div>}
      </div>

      <nav
        aria-label="Settings pages"
        className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-line"
      >
        <PageTab to="/settings" label="Store rules" exact />
        <PageTab to="/staff" label="Staff" count={staffCount} />
        <PageTab to="/forwarders" label="Forwarders" count={forwardersCount} />
      </nav>
    </header>
  );
}
