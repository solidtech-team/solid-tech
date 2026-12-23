import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";
import { ChinaOrderForm } from "@/features/receiving/china-order-form";

/** Admin-only page for entering a new China order (business-flow, step 3). */
export function ChinaOrderCreatePage() {
  const navigate = useNavigate();

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <header className="flex flex-col gap-2">
        <Link
          to="/buying/orders"
          className="inline-flex min-h-tap-target w-fit items-center gap-1 type-label text-ink-muted no-underline hover:text-ink"
        >
          <ChevronLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
          China orders
        </Link>
        <h1 className="type-page-title text-balance text-ink">New China order</h1>
      </header>

      <ChinaOrderForm
        onSaved={() => void navigate({ to: "/buying/orders" })}
        onCancel={() => void navigate({ to: "/buying/orders" })}
      />
    </div>
  );
}
