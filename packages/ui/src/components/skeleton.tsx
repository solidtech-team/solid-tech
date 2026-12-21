import type * as React from "react";
import { cn } from "cn";

// DESIGN.md "Skeleton": a block the size of what replaces it. It shows only when loading takes
// longer than 200ms, then at once (`appear-late`), and never shimmers. Say what is loading beside
// it for screen readers.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn("appear-late rounded-sm bg-shelf", className)}
      {...props}
    />
  );
}

export { Skeleton };
