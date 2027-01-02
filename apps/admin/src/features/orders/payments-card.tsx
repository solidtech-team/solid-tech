import type { OrderPayments, Payment } from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Card, CardHeader } from "@solid-tech/ui/components/card";
import { Price } from "@solid-tech/ui/components/price";
import { paymentMethods, paymentStatuses } from "@/features/orders/order-labels";
import { formatCount, formatKhr, formatUsd } from "@/lib/format";
import { formatShopDateTime } from "@/lib/phnom-penh-time";

/** An order's payments, oldest first, then what is paid and what is left. */
export function PaymentsCard({ order }: { order: OrderPayments }) {
  const { label, tone } = paymentStatuses[order.paymentStatus];
  return (
    <Card>
      <CardHeader className="flex items-center justify-between border-b border-line px-4 md:px-5">
        <h2 className="type-section-title text-ink">Payments</h2>
        <Badge tone={tone}>{label}</Badge>
      </CardHeader>
      {order.items.length > 0 ? (
        <ul className="divide-y divide-line">
          {order.items.map((payment) => (
            <PaymentRow key={payment.id} payment={payment} />
          ))}
        </ul>
      ) : (
        <p className="px-4 py-8 type-body-sm text-ink-muted md:px-5">No payments yet.</p>
      )}
      <div className="flex flex-col gap-2 border-t border-line p-4 md:items-end md:px-5">
        <dl className="flex flex-col gap-1 md:w-side-panel">
          <div className="flex items-baseline justify-between gap-6">
            <dt className="type-body-sm text-ink-muted">Paid</dt>
            <dd>
              <Price size="table" amount={formatUsd(order.paid)} />
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-6">
            <dt className="type-section-title">Left to pay</dt>
            <dd>
              <Price size="large" amount={formatUsd(order.leftToPay)} />
            </dd>
          </div>
          {hasLeftToPay(order) && (
            <div className="flex items-baseline justify-between gap-6 text-ink-muted">
              <dt className="type-body-sm">In KHR</dt>
              <dd className="type-khr-lg">{formatKhr(order.leftToPayKhr)}</dd>
            </div>
          )}
        </dl>
        {hasLeftToPay(order) && (
          <p className="type-caption text-pretty text-ink-muted md:text-right">
            At {formatCount(order.exchangeRate)} riel per dollar, the rate when the order was saved
          </p>
        )}
      </div>
    </Card>
  );
}

const hasLeftToPay = (order: OrderPayments) => order.leftToPayKhr !== "0";

function PaymentRow({ payment }: { payment: Payment }) {
  return (
    <li className="flex items-baseline justify-between gap-6 px-4 py-3 md:px-5">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="type-label text-ink">{paymentMethods[payment.method]}</p>
        <p className="type-caption wrap-anywhere text-ink-muted">
          <time dateTime={payment.paidAt} className="whitespace-nowrap">
            {formatShopDateTime(payment.paidAt)}
          </time>
          {payment.receivedByName && ` · ${payment.receivedByName}`}
        </p>
        {payment.currency === "KHR" && (
          <p className="type-caption text-ink-muted">
            {formatKhr(payment.amount)} at {formatCount(payment.exchangeRate)}
          </p>
        )}
      </div>
      <Price size="table" amount={formatUsd(payment.amountUsd)} className="shrink-0" />
    </li>
  );
}
