import { useGetChinaOrder } from "@solid-tech/api-client";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronLeftIcon, LockIcon } from "lucide-react";
import { LoadError } from "@/components/load-error";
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
        onSaved={(orderId) =>
          void navigate({ to: "/buying/orders/$id", params: { id: String(orderId) } })
        }
        onCancel={() => void navigate({ to: "/buying/orders" })}
      />
    </div>
  );
}

/** Admin-only page for editing an ordered China order before its batch is costed. */
export function ChinaOrderEditPage({ orderId }: { orderId: number }) {
  const navigate = useNavigate();
  const orderQuery = useGetChinaOrder(orderId);
  const order = orderQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
      <header className="flex flex-col gap-2">
        <Link
          to="/buying/orders/$id"
          params={{ id: String(orderId) }}
          className="inline-flex min-h-tap-target w-fit items-center gap-1 type-label text-ink-muted no-underline hover:text-ink"
        >
          <ChevronLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
          Back to order
        </Link>
        <h1 className="type-page-title text-balance text-ink">Edit China order</h1>
      </header>

      {orderQuery.isError && (
        <LoadError
          error={orderQuery.error}
          isStale={order !== undefined}
          isRetrying={orderQuery.isFetching}
          onRetry={() => void orderQuery.refetch()}
        />
      )}

      {order ? (
        order.editable ? (
          <ChinaOrderForm
            order={order}
            onSaved={(savedId) =>
              void navigate({ to: "/buying/orders/$id", params: { id: String(savedId) } })
            }
            onCancel={() =>
              void navigate({ to: "/buying/orders/$id", params: { id: String(order.id) } })
            }
          />
        ) : (
          <Callout tone="quiet">
            <LockIcon aria-hidden="true" />
            <CalloutTitle>This order can't be edited anymore.</CalloutTitle>
            <CalloutDescription>
              Only ordered China orders that are not in a costed batch can be changed.
            </CalloutDescription>
          </Callout>
        )
      ) : (
        !orderQuery.isError && <Skeleton className="h-64 rounded-lg" />
      )}
    </div>
  );
}
