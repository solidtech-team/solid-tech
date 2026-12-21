import type { ReactNode } from "react";

// Stand-in for pages that don't exist yet. Replace it in the card that builds the page.
export function PlaceholderPage({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children?: ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h1 className="type-page-title">{title}</h1>
      <p className="type-body-sm text-ink-muted">{note ?? "Coming in a later card."}</p>
      {children}
    </section>
  );
}
