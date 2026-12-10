import { buttonVariants } from "@solid-tech/ui/components/button";
import { Link } from "@tanstack/react-router";
import { EyeIcon, LockIcon, ShoppingCartIcon } from "lucide-react";
import type { AdminOnlySection } from "@/lib/staff-session";
import { cn } from "@/lib/utils";

// Key Screens artboard #67 ("Staff · Employee menu, admin page refused", PLT-4).
export function AdminOnlyGuard({
  section,
  staffName,
}: {
  section: AdminOnlySection;
  staffName: string;
}) {
  const heading = `${section.title} is for admins`;

  return (
    <div className="flex flex-1 items-center justify-center py-8">
      <section
        aria-label={heading}
        className="flex w-full max-w-lg flex-col gap-6 rounded-lg bg-surface-raised p-8 shadow-border"
      >
        <div className="flex flex-col gap-3">
          <span
            aria-hidden="true"
            className="grid size-12 place-items-center rounded-md bg-surface-sunken text-ink-muted"
          >
            <LockIcon className="size-5" strokeWidth={2} />
          </span>
          <h1 className="type-headline text-ink">{heading}</h1>
          <p className="type-body-sm text-ink-muted">
            You’re signed in as {staffName}, an employee. {section.detail}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link to="/" className={buttonVariants({ variant: "primary" })}>
            Go to Overview
          </Link>
          <Link
            to="/pos"
            className={cn(buttonVariants({ variant: "secondary" }), "border-line-strong!")}
          >
            <ShoppingCartIcon className="size-5" strokeWidth={2} aria-hidden="true" />
            Sell
          </Link>
        </div>

        <div className="flex items-start gap-3 rounded-lg bg-surface-sunken px-5 py-4">
          <EyeIcon
            className="mt-px size-5 shrink-0 text-ink-muted"
            strokeWidth={2}
            aria-hidden="true"
          />
          <div className="flex flex-col gap-1">
            <p className="type-label text-ink">Only admins see</p>
            <p className="type-body-sm text-ink-muted">
              Reports, Settings and staff accounts, adding costs to an arrival, and every cost,
              average cost and profit figure.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
