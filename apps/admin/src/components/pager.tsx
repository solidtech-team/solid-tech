import { Button } from "@solid-tech/ui/components/button";
import { CardFooter } from "@solid-tech/ui/components/card";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

/** Previous and Next under a list; nothing when everything fits on one page. Pages count from 0. */
export function Pager({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <CardFooter className="flex flex-wrap items-center justify-between gap-3">
      <p className="type-body-sm text-ink-muted tabular-nums">
        Page {page + 1} of {totalPages}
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
