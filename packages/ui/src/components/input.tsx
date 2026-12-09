import * as React from "react";
import { Input as InputPrimitive } from "@base-ui/react/input";
import { cn } from "cn";

// DESIGN.md "Components > Field": 44px, 1px line-strong border, body text (16px, so phones
// don't zoom). The border turns primary on focus and danger when aria-invalid.
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-control-md w-full min-w-0 rounded-md border border-line-strong bg-surface-raised px-3 type-body text-ink transition-control placeholder:text-ink-faint focus:border-primary disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint aria-invalid:border-danger file:border-0 file:bg-transparent file:type-label",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
