import { buttonVariants } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import { Link } from "@tanstack/react-router";
import { EyeIcon, LockIcon, ShoppingCartIcon } from "lucide-react";
import { useId } from "react";
import type { AdminOnlySection } from "@/lib/staff-session";

// Key Screens artboard #67 ("Staff · Employee menu, admin page refused", PLT-4).
export function AdminOnlyGuard({
  section,
  staffName,
}: {
  section: AdminOnlySection;
  staffName: string;
}) {
  const headingId = useId();
  const heading = `${section.title} is for admins`;

  return (
    <div className="flex flex-1 items-center justify-center py-8">
      <section
        aria-labelledby={headingId}
        className="flex w-full max-w-lg flex-col gap-6 rounded-lg bg-surface-raised p-8 shadow-border"
      >
        <div className="flex flex-col gap-3">
          <span
            aria-hidden="true"
            className="grid size-12 place-items-center rounded-md bg-surface-sunken text-ink-muted"
          >
            <LockIcon className="size-5" strokeWidth={2} />
          </span>
          <h1 id={headingId} className="type-headline text-balance text-ink">
            {heading}
          </h1>
          <p className="type-body-sm text-pretty text-ink-muted">
            You’re signed in as {staffName}, an employee. {section.detail}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link to="/" className={buttonVariants({ variant: "primary" })}>
            Go to Overview
          </Link>
          <Link to="/pos" className={buttonVariants({ variant: "secondary" })}>
            <ShoppingCartIcon className="size-5" strokeWidth={2} aria-hidden="true" />
            Sell
          </Link>
        </div>

        <Callout tone="quiet">
          <EyeIcon strokeWidth={2} aria-hidden="true" />
          <CalloutTitle>Only admins see</CalloutTitle>
          <CalloutDescription>
            Reports, Settings and staff accounts, adding costs to an arrival, and every cost,
            average cost and profit figure.
          </CalloutDescription>
        </Callout>
      </section>
    </div>
  );
}
