import { ArrowRightIcon } from "lucide-react";
import type { KeyboardEvent } from "react";
import { formatCount } from "@/lib/format";

// Parts of the dialogs that change a variant's stock by hand.

/** Enter saves from the note too, which is one or two sentences. Shift+Enter is a new line. */
export function saveOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

/** What saving will do, or, as `notice`, why Save is off. */
export function StockChangeResult({
  from,
  to,
  notice,
}: {
  from: number;
  to: number | null;
  notice?: string;
}) {
  const change = (to ?? 0) - from;
  return (
    <div
      role="status"
      className="flex min-h-12 items-center justify-between gap-3 rounded-md bg-surface-sunken px-4 py-3 type-body-sm text-ink tabular-nums"
    >
      {notice ?? (
        <>
          <span className="flex items-center gap-2 type-label">
            <span className="sr-only">Stock goes from</span>
            {formatCount(from)}
            <ArrowRightIcon className="size-4 text-ink-muted" strokeWidth={2} aria-hidden="true" />
            <span className="sr-only">to</span>
            {formatCount(to ?? 0)}
          </span>
          <span>
            {formatCount(Math.abs(change))} {change < 0 ? "fewer" : "more"}
          </span>
        </>
      )}
    </div>
  );
}
