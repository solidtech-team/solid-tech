import { Card } from "@solid-tech/ui/components/card";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Horizontal strip of plain figures in one card (DESIGN.md "Figure strip").
 * On phones, two figures sit side by side and a third spans the row below; from `md` up they share
 * the width evenly.
 */
export function FigureStrip({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <Card>
      <dl
        aria-label={label}
        className="grid grid-cols-2 md:auto-cols-fr md:grid-flow-col md:grid-cols-none"
      >
        {children}
      </dl>
    </Card>
  );
}

/** One part of a `FigureStrip`. `className` controls borders and optional value colour. */
export function FigureItem({
  label,
  value,
  footnote,
  className,
}: {
  label: string;
  value: string;
  footnote: string;
  className?: string;
}) {
  return (
    <div className={cn("border-line px-4 py-4 md:px-5", className)}>
      <dt className="type-body-sm text-ink-muted">{label}</dt>
      <dd className="type-stat">{value}</dd>
      <dd className="type-caption text-ink-muted">{footnote}</dd>
    </div>
  );
}
