import { Button } from "@solid-tech/ui/components/button";
import { CardFooter } from "@solid-tech/ui/components/card";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { formatCount } from "@/lib/format";

/**
 * A list's footer: "1–20 of 25 products", with Previous and Next when there is more than one
 * page. Nothing under an empty list. Pages count from 0.
 */
export function Pager({
  page,
  shown,
  noun,
  plural,
  onPageChange,
}: {
  /** The page asked for, which `shown` may still be loading. */
  page: number;
  shown: { items: unknown[]; page: number; size: number; totalItems: number; totalPages: number };
  /** One row, in the singular: "product". */
  noun: string;
  /** Optional irregular plural (defaults to `${noun}s`), e.g. "batches". */
  plural?: string;
  onPageChange: (page: number) => void;
}) {
  const { items, totalItems, totalPages } = shown;
  if (items.length === 0) return null;
  const label = totalItems === 1 ? noun : (plural ?? `${noun}s`);
  const total = `${formatCount(totalItems)} ${label}`;
  if (totalPages <= 1) {
    return (
      <CardFooter className="justify-start">
        <p className="tabular-nums">{total}</p>
      </CardFooter>
    );
  }

  const first = shown.page * shown.size + 1;
  const last = first + items.length - 1;
  return (
    <CardFooter className="flex-wrap justify-between gap-3">
      <p className="tabular-nums">
        {formatCount(first)}–{formatCount(last)} of {total}
      </p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={page <= 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
        >
          <ChevronLeftIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Previous
        </Button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={page + 1 >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRightIcon strokeWidth={2} aria-hidden="true" data-icon="inline-end" />
        </Button>
      </div>
    </CardFooter>
  );
}
