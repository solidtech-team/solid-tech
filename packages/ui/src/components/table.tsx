"use client";

import * as React from "react";
import { cn } from "cn";

// DESIGN.md "Data table" and "Keeping things apart": text columns first, `numeric` ones last. The
// 16px side padding puts 32px between columns. Only the name column wraps: give its cells
// `whitespace-normal wrap-anywhere`. A table never scrolls sideways: drop a column instead. A row
// that opens something adds its own `hover:bg-shelf`.
function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full overflow-clip">
      <table
        data-slot="table"
        className={cn(
          "w-full border-separate border-spacing-0 caption-bottom type-body-sm text-ink",
          className,
        )}
        {...props}
      />
    </div>
  );
}

// Sticks to the top of the page. The row lines are on the cells, in separated borders, because a
// collapsed border doesn't stick with its row.
function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("sticky top-0 z-10 bg-surface-sunken [&_tr]:h-10", className)}
      {...props}
    />
  );
}

// The scroll margin keeps a link reached with Shift+Tab out from under the stuck header.
function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("last:[&_tr:last-child>*]:border-0 [&_:is(a,button)]:scroll-mt-12", className)}
      {...props}
    />
  );
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t border-line bg-surface-sunken font-semibold [&>tr]:last:border-b-0",
        className,
      )}
      {...props}
    />
  );
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "h-14 has-aria-expanded:bg-shelf data-[state=selected]:bg-primary-soft",
        className,
      )}
      {...props}
    />
  );
}

// A header and its cells share this, so they can't be aligned differently. The 48px keeps a text
// column readable if one ever follows a number column; put number columns last instead.
const numericClass = "text-right tabular-nums";
const afterNumericClass = "[[data-numeric]+&]:pl-12";

function TableHead({
  className,
  numeric = false,
  ...props
}: React.ComponentProps<"th"> & { numeric?: boolean }) {
  return (
    <th
      data-slot="table-head"
      data-numeric={numeric || undefined}
      className={cn(
        "h-10 border-b border-line px-4 text-left align-middle type-label whitespace-nowrap text-ink-muted first:pl-5 last:pr-5 [&:has([role=checkbox])]:pr-0",
        numeric ? numericClass : afterNumericClass,
        className,
      )}
      {...props}
    />
  );
}

function TableCell({
  className,
  numeric = false,
  ...props
}: React.ComponentProps<"td"> & { numeric?: boolean }) {
  return (
    <td
      data-slot="table-cell"
      data-numeric={numeric || undefined}
      className={cn(
        "border-b border-line px-4 py-2 align-middle whitespace-nowrap first:pl-5 last:pr-5 [&:has([role=checkbox])]:pr-0",
        numeric ? numericClass : afterNumericClass,
        className,
      )}
      {...props}
    />
  );
}

function TableCaption({ className, ...props }: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 type-body-sm text-ink-muted", className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableFooter, TableHead, TableRow, TableCell, TableCaption };
