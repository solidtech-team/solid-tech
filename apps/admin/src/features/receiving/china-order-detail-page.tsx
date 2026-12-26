import { useGetChinaOrder, type ChinaOrderDetail } from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
} from "@solid-tech/ui/components/callout";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Link } from "@tanstack/react-router";
import { ArrowLeftIcon, ExternalLinkIcon, LockIcon, PencilIcon, XCircleIcon } from "lucide-react";
import { useState } from "react";
import { FigureItem, FigureStrip } from "@/components/figure-strip";
import { LoadError } from "@/components/load-error";
import { ChinaOrderCancelDialog } from "@/features/receiving/china-order-cancel-dialog";
import {
  chinaOrderStatusTone,
  formatChinaOrderDate,
  formatChinaOrderStatus,
} from "@/features/receiving/china-order-labels";
import { ChinaTrackingSection } from "@/features/receiving/china-tracking-section";
import { formatChinaPlatform, formatDisplayUrl } from "@/features/receiving/platform-labels";
import { formatCny, formatCount, formatUsd } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Admin-only China order detail page (business-flow, step 3). */
export function ChinaOrderDetailPage({ orderId }: { orderId: number }) {
  const isValidOrderId = Number.isInteger(orderId) && orderId > 0;
  const orderQuery = useGetChinaOrder(orderId, {
    // Another order or a top-up can lock this one's total, so the cached copy isn't enough.
    query: { enabled: isValidOrderId, refetchOnMount: "always" },
  });
  const order = orderQuery.data;

  if (!isValidOrderId) {
    return (
      <div className="flex w-full max-w-3xl flex-col gap-4">
        <BackToChinaOrders />
        <Callout tone="danger">
          <NoticeIcon kind="problem" strokeWidth={2} />
          <CalloutTitle>We can&apos;t find that China order.</CalloutTitle>
          <CalloutDescription>
            Go back to China orders and pick the order you want to open.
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

  return (
    <div className="flex flex-col gap-4">
      <BackToChinaOrders />

      {orderQuery.isError && (
        <LoadError
          error={orderQuery.error}
          isStale={order !== undefined}
          isRetrying={orderQuery.isFetching}
          onRetry={() => void orderQuery.refetch()}
        />
      )}

      {order ? (
        <ChinaOrderDetailContent order={order} />
      ) : (
        !orderQuery.isError && (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-12 w-2/3 rounded-md" />
            <Skeleton className="h-24 rounded-lg" />
            <Skeleton className="h-64 rounded-lg" />
          </div>
        )
      )}
    </div>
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

function ChinaOrderDetailContent({ order }: { order: ChinaOrderDetail }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const shippingFootnote =
    order.chinaShippingCny != null
      ? `Items ${formatCny(order.subtotalCny)} + shipping ${formatCny(order.chinaShippingCny)}`
      : "No separate China shipping";

  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="type-page-title break-all text-ink">{order.platformOrderNo}</h1>
            <Badge tone={chinaOrderStatusTone(order.status)}>
              {formatChinaOrderStatus(order.status)}
            </Badge>
          </div>
          <p className="type-body-sm text-ink-muted">
            {formatChinaPlatform(order.platform)} · Ordered {formatChinaOrderDate(order.orderedOn)}{" "}
            · Recorded by {order.createdByName}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {order.editable ? (
            <Link
              to="/buying/orders/$id/edit"
              params={{ id: String(order.id) }}
              className={buttonVariants({ variant: "secondary" })}
            >
              <PencilIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Edit order
            </Link>
          ) : (
            <span className="inline-flex h-control-md items-center gap-1 px-2 type-body-sm text-ink-muted">
              <LockIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Locked
            </span>
          )}
          {order.cancellable && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => setCancelOpen(true)}
              className="text-danger hover:text-danger"
            >
              <XCircleIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Cancel order
            </Button>
          )}
        </div>
      </header>

      <FigureStrip label="Order cost summary">
        <FigureItem
          label="Total (CNY)"
          value={formatCny(order.totalCny)}
          footnote={shippingFootnote}
          className="max-md:col-span-2"
        />
        <FigureItem
          label="Cost (USD)"
          value={formatUsd(order.totalUsd)}
          footnote="Rounded to the cent"
          className="max-md:col-span-2 max-md:border-t md:border-l"
        />
        <FigureItem
          label="Locked rate"
          value={order.cnyPerUsd}
          footnote="CNY per 1 USD"
          className="max-md:col-span-2 max-md:border-t md:border-l"
        />
      </FigureStrip>

      {order.note && (
        <Card>
          <CardHeader>
            <CardTitle>Note</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="type-body-sm whitespace-pre-wrap wrap-anywhere text-ink">{order.note}</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Order lines</CardTitle>
        </CardHeader>
        <div className="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-2/5">Variant</TableHead>
                <TableHead>Link</TableHead>
                <TableHead numeric>Qty</TableHead>
                <TableHead numeric>Unit (CNY)</TableHead>
                <TableHead numeric>Line total (CNY)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.items.map((line) => (
                <TableRow key={line.id}>
                  <TableCell className="whitespace-normal wrap-anywhere">
                    <span className="block type-label text-ink">{line.productName}</span>
                    <span className="block type-caption text-ink-muted">{line.variantLabel}</span>
                  </TableCell>
                  <TableCell className="max-w-56 whitespace-normal">
                    {line.productLinkUrl ? (
                      <a
                        href={line.productLinkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 type-body-sm break-all text-primary hover:underline"
                      >
                        <span className="line-clamp-1">
                          {formatDisplayUrl(line.productLinkUrl)}
                        </span>
                        <ExternalLinkIcon
                          className="size-4 shrink-0"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                      </a>
                    ) : (
                      <span className="type-body-sm text-ink-muted">—</span>
                    )}
                  </TableCell>
                  <TableCell numeric className="text-ink-muted">
                    {formatCount(line.quantity)}
                  </TableCell>
                  <TableCell numeric className="text-ink-muted">
                    {formatCny(line.unitPriceCny)}
                  </TableCell>
                  <TableCell numeric className="font-semibold">
                    {formatCny(line.lineTotalCny)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <ul className="divide-y divide-line md:hidden">
          {order.items.map((line) => (
            <li key={line.id} className="flex flex-col gap-2 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 wrap-anywhere">
                  <p className="type-label text-ink">{line.productName}</p>
                  <p className="type-caption text-ink-muted">{line.variantLabel}</p>
                </div>
                <span className="shrink-0 type-label text-ink tabular-nums">
                  {formatCny(line.lineTotalCny)}
                </span>
              </div>
              <p className="type-caption text-ink-muted tabular-nums">
                {formatCount(line.quantity)} × {formatCny(line.unitPriceCny)}
              </p>
              {line.productLinkUrl && (
                <a
                  href={line.productLinkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    "inline-flex items-center gap-1 type-caption break-all text-primary hover:underline",
                  )}
                >
                  <span className="line-clamp-1">{formatDisplayUrl(line.productLinkUrl)}</span>
                  <ExternalLinkIcon
                    className="size-4 shrink-0"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                </a>
              )}
            </li>
          ))}
        </ul>

        {order.editable && (
          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              {order.totalIncreaseLocked
                ? "A top-up or another order changed the CNY balance after this order, so edits can't raise its total. Lines and shipping lock once this order is in a costed batch."
                : "Lines and China shipping lock once this order is in a costed batch."}
            </p>
          </CardFooter>
        )}
      </Card>

      <ChinaTrackingSection order={order} />

      <ChinaOrderCancelDialog order={order} open={cancelOpen} onOpenChange={setCancelOpen} />
    </>
  );
}
