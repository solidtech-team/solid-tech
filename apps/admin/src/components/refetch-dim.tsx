import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * A list that keeps its old rows, dimmed, while a new page, search or filter loads
 * (DESIGN.md "Loading"). Pass the query's `isPlaceholderData` (with `keepPreviousData`).
 */
export function RefetchDim({ isStale, children }: { isStale: boolean; children: ReactNode }) {
  return (
    <div
      aria-busy={isStale}
      className={cn("transition-opacity duration-150 ease-out", isStale && "opacity-60")}
    >
      {children}
    </div>
  );
}
