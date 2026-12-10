import { ChevronDownIcon } from "lucide-react";
import { cn } from "cn";
import type * as React from "react";

// DESIGN.md "Components > Field": 44px, 1px line-strong border, body text (16px, so phones
// don't zoom). The border turns primary on focus and danger when aria-invalid.
function Select({ className, children, ...props }: React.ComponentProps<"select">) {
  return (
    <div className="relative w-full">
      <select
        data-slot="select"
        className={cn(
          "h-control-md w-full min-w-0 appearance-none rounded-md border border-line-strong bg-surface-raised pr-10 pl-3 type-body text-ink transition-control focus:border-primary disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint aria-invalid:border-danger",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDownIcon
        aria-hidden="true"
        strokeWidth={2}
        className="pointer-events-none absolute top-1/2 right-3 size-5 -translate-y-1/2 text-ink-muted"
      />
    </div>
  );
}

export { Select };
