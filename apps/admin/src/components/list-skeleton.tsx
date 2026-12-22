import { Skeleton } from "@solid-tech/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import type { ReactNode } from "react";

const ROWS = Array.from({ length: 10 }, (_, index) => index);

/**
 * A list's first load (DESIGN.md "Skeleton"): nothing for 200ms, then its real header over ten
 * empty rows of the real height. `columns` holds one entry per column after the first.
 * `photo` is off for a list whose rows have none.
 */
export function ListSkeleton({
  label,
  header,
  columns,
  photo = true,
}: {
  label: string;
  /** The list's own header row. */
  header: ReactNode;
  columns: { numeric?: boolean; className?: string }[];
  photo?: boolean;
}) {
  return (
    <div className="appear-late">
      <p role="status" className="sr-only">
        {label}
      </p>
      <div aria-hidden="true" className="hidden md:block">
        <Table>
          <TableHeader>{header}</TableHeader>
          <TableBody>
            {ROWS.map((row) => (
              <TableRow key={row}>
                <TableCell>
                  <SkeletonName photo={photo} />
                </TableCell>
                {columns.map(({ numeric, className }, index) => (
                  <TableCell key={index} numeric={numeric} className={className}>
                    <Skeleton className={numeric ? "ml-auto h-4 w-12" : "h-4 w-24"} />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul aria-hidden="true" className="divide-y divide-line md:hidden">
        {ROWS.map((row) => (
          <li key={row} className="flex flex-col gap-2 p-4">
            <SkeletonName photo={photo} />
            <Skeleton className="h-5 w-2/5" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function SkeletonName({ photo }: { photo: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {photo && <Skeleton className="size-10 shrink-0" />}
      <Skeleton className="h-4 w-3/5" />
    </div>
  );
}
