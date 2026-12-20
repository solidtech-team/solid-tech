import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import { Link, type LinkProps } from "@tanstack/react-router";
import { PlusIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type AddActionProps = { label: string } & (
  | { to: LinkProps["to"]; onClick?: never }
  | { onClick: () => void; to?: never }
);

// A list page's "add" action (DESIGN.md "Page header"): the labelled button in the header from
// `md` up, a round + above the tab bar below it. CSS shows one at a time, so a screen reader
// meets only one. `pb-tabbar` on the page leaves room for the round one.
export function AddAction({ label, to, onClick }: AddActionProps) {
  const labelled = (
    <>
      <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
      {label}
    </>
  );
  const plus = <PlusIcon strokeWidth={2} aria-hidden="true" />;

  return (
    <>
      <div className="hidden md:block">
        {to ? (
          <Link to={to} className={buttonVariants()}>
            {labelled}
          </Link>
        ) : (
          <Button onClick={onClick}>{labelled}</Button>
        )}
      </div>
      <div data-slot="floating-action" className="floating-action md:hidden">
        {to ? (
          <Link to={to} aria-label={label} className={cn(buttonVariants({ size: "floating" }))}>
            {plus}
          </Link>
        ) : (
          <Button size="floating" aria-label={label} onClick={onClick}>
            {plus}
          </Button>
        )}
      </div>
    </>
  );
}
