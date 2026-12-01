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
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-sm text-gray-500">{note ?? "Coming in a later card."}</p>
      {children}
    </section>
  );
}
