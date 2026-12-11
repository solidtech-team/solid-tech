import { cn } from "cn";
import type * as React from "react";

// DESIGN.md "Components > Field": 1px line-strong border, body text (16px, so phones don't
// zoom). The border turns primary on focus and danger when aria-invalid.
function Textarea({ className, rows = 3, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      rows={rows}
      data-slot="textarea"
      className={cn(
        "w-full min-w-0 resize-y rounded-md border border-line-strong bg-surface-raised px-3 py-3 type-body text-ink transition-control placeholder:text-ink-faint focus:border-primary disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint aria-invalid:border-danger",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
