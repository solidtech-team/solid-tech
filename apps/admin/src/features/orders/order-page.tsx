import { problemOf, useGetOrderPayments, type OrderPayments } from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import { Card } from "@solid-tech/ui/components/card";
import { Price } from "@solid-tech/ui/components/price";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { Link } from "@tanstack/react-router";
import { ChevronLeftIcon } from "lucide-react";
import { LoadError } from "@/components/load-error";
import { orderStatuses } from "@/features/orders/order-labels";
import { PaymentsCard } from "@/features/orders/payments-card";
import { formatUsd } from "@/lib/format";

/** One order: what it costs, what is paid and what is left (business-flow, Payments and currency). */
export function OrderPage({ orderId }: { orderId: number }) {
  const isValidId = Number.isInteger(orderId);
  const orderQuery = useGetOrderPayments(orderId, {
    query: {
      enabled: isValidId,
      // Another staff member may have recorded a payment, so the cached copy isn't enough.
      staleTime: 0,
      // Once the API has answered, asking again gives the same answer (no such order).
      retry: (failureCount, error) => !problemOf(error) && failureCount < 3,
    },
  });
  const order = orderQuery.data;

  return (
    <div className="flex flex-col gap-4">
      <BackToOrders />
      {!isValidId || problemOf(orderQuery.error)?.code === "NOT_FOUND" ? (
        <OrderNotFound />
      ) : (
        <>
          {orderQuery.isError && (
            <Card>
              <LoadError
                error={orderQuery.error}
                isStale={order !== undefined}
                isRetrying={orderQuery.isFetching}
                onRetry={() => void orderQuery.refetch()}
              />
            </Card>
          )}
          {order ? (
            <>
              <OrderHeader order={order} />
              {/* One per order, so a message or an open form never follows to the next one. */}
              <PaymentsCard key={order.orderId} order={order} />
            </>
          ) : (
            !orderQuery.isError && <OrderSkeleton />
          )}
        </>
      )}
    </div>
  );
}

function OrderHeader({ order }: { order: OrderPayments }) {
  const { label, tone } = orderStatuses[order.orderStatus];
  return (
    <header className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 translate="no" className="type-page-title text-ink">
          {order.orderCode}
        </h1>
        <Badge tone={tone}>{label}</Badge>
      </div>
      <p className="flex items-baseline gap-2 type-body-sm text-ink-muted">
        Total
        <Price size="table" amount={formatUsd(order.total)} className="text-ink" />
      </p>
    </header>
  );
}

function OrderSkeleton() {
  return (
    <div className="flex appear-late flex-col gap-4">
      <p role="status" className="sr-only">
        Loading order…
      </p>
      <div aria-hidden="true" className="flex flex-col gap-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-24" />
      </div>
      <Skeleton className="h-64 rounded-lg" />
    </div>
  );
}

function BackToOrders() {
  return (
    <Link
      to="/orders"
      className="-my-3 -ml-1 inline-flex min-h-tap-target w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ChevronLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Orders
    </Link>
  );
}

function OrderNotFound() {
  return (
    <Callout tone="danger">
      <NoticeIcon kind="problem" strokeWidth={2} />
      <CalloutTitle>We can’t find that order.</CalloutTitle>
      <CalloutDescription>Go back to Orders and pick the one you want to open.</CalloutDescription>
      <CalloutActions>
        <Link to="/orders" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          Go to orders
        </Link>
      </CalloutActions>
    </Callout>
  );
}
