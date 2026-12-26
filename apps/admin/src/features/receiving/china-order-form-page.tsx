import { useGetChinaOrder } from "@solid-tech/api-client";
import { buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, LockIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { LoadError } from "@/components/load-error";
import { ChinaOrderForm } from "@/features/receiving/china-order-form";

/**
 * Opens the saved order once a save succeeded, without asking "Leave without saving?". Only while
 * the form page is still mounted: if the admin left during the save, they may be on another page
 * by now and shouldn't be pulled back.
 */
function useOpenOrderAfterSave() {
  const navigate = useNavigate();
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return async (orderId: number) => {
    if (isOpen.current) {
      await navigate({
        to: "/buying/orders/$id",
        params: { id: String(orderId) },
        ignoreBlocker: true,
      });
    }
  };
}

/** Admin-only page for entering a new China order (business-flow, step 3). */
export function ChinaOrderCreatePage() {
  const navigate = useNavigate();
  const openOrderAfterSave = useOpenOrderAfterSave();

  return (
    <ChinaOrderForm
      onSaved={openOrderAfterSave}
      onCancel={() => void navigate({ to: "/buying/orders" })}
    />
  );
}

/** Admin-only page for editing an ordered China order before its batch is costed. */
export function ChinaOrderEditPage({ orderId }: { orderId: number }) {
  const navigate = useNavigate();
  const openOrderAfterSave = useOpenOrderAfterSave();
  const isValidOrderId = Number.isInteger(orderId) && orderId > 0;
  const orderQuery = useGetChinaOrder(orderId, {
    query: { enabled: isValidOrderId, refetchOnMount: "always" },
  });
  const order = orderQuery.data;
  const loadedOrderIdRef = useRef<number | null>(null);
  if (orderQuery.isFetchedAfterMount && !orderQuery.isError && order) {
    loadedOrderIdRef.current = orderId;
  }
  const hasFreshOrder = loadedOrderIdRef.current === orderId && order !== undefined;

  if (!isValidOrderId) {
    return (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <BackToChinaOrders />
        <Callout tone="danger">
          <NoticeIcon kind="problem" strokeWidth={2} />
          <CalloutTitle>We can&apos;t find that China order.</CalloutTitle>
          <CalloutDescription>
            Go back to China orders and pick the order you want to edit.
          </CalloutDescription>
          <CalloutActions>
            <Link
              to="/buying/orders"
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Go to China orders
            </Link>
          </CalloutActions>
        </Callout>
      </div>
    );
  }

  if (!hasFreshOrder && (orderQuery.isPending || !orderQuery.isFetchedAfterMount)) {
    return <ChinaOrderFormSkeleton orderId={orderId} />;
  }

  if (!hasFreshOrder && orderQuery.isError) {
    return (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <BackToOrder orderId={orderId} />
        <LoadError
          error={orderQuery.error}
          isStale={false}
          isRetrying={orderQuery.isFetching}
          onRetry={() => void orderQuery.refetch()}
        />
      </div>
    );
  }

  if (!order) return null;

  if (!order.editable) {
    return (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <BackToOrder orderId={orderId} />
        <h1 className="type-page-title text-balance text-ink">Edit China order</h1>
        <Callout tone="quiet">
          <LockIcon strokeWidth={2} aria-hidden="true" />
          <CalloutTitle>This order can&apos;t be edited anymore.</CalloutTitle>
          <CalloutDescription>
            Only ordered China orders that are not in a costed batch can be changed.
          </CalloutDescription>
          <CalloutActions>
            <Link
              to="/buying/orders/$id"
              params={{ id: String(order.id) }}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Back to order
            </Link>
          </CalloutActions>
        </Callout>
      </div>
    );
  }

  return (
    <ChinaOrderForm
      key={order.id}
      order={order}
      onSaved={openOrderAfterSave}
      onCancel={() => void navigate({ to: "/buying/orders/$id", params: { id: String(order.id) } })}
    />
  );
}

function BackToChinaOrders() {
  return (
    <Link
      to="/buying/orders"
      className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Back to China orders
    </Link>
  );
}

function BackToOrder({ orderId }: { orderId: number }) {
  return (
    <Link
      to="/buying/orders/$id"
      params={{ id: String(orderId) }}
      className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Back to order
    </Link>
  );
}

function ChinaOrderFormSkeleton({ orderId }: { orderId: number }) {
  return (
    <div className="flex flex-col gap-4">
      <BackToOrder orderId={orderId} />
      <div className="appear-late flex flex-col gap-4">
        <p role="status" className="sr-only">
          Loading China order…
        </p>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <div className="flex items-center lg:min-h-topbar lg:py-2">
            <Skeleton className="h-8 w-2/5" />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_var(--spacing-side-panel)]">
            <Skeleton className="h-96 rounded-lg" />
            <Skeleton className="h-80 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
