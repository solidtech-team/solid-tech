import type { MouseEvent } from "react";

/**
 * Makes a whole table row open its item. A link or button inside the row keeps its own action,
 * and selecting text in the row opens nothing.
 */
export function openOnRowClick(open: () => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    open();
  };
}
