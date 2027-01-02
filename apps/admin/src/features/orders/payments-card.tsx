import type { OrderPayments, Payment, ProblemNotice } from "@solid-tech/api-client";
import { Badge } from "@solid-tech/ui/components/badge";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardFooter, CardHeader } from "@solid-tech/ui/components/card";
import { ErrorSummary } from "@solid-tech/ui/components/error-summary";
import { Price } from "@solid-tech/ui/components/price";
import { PlusIcon } from "lucide-react";
import { useRef, useState } from "react";
import { LeftToPay } from "@/features/orders/left-to-pay";
import { paymentMethods, paymentStatuses } from "@/features/orders/order-labels";
import { RecordPaymentDialog } from "@/features/orders/record-payment-dialog";
import { formatCount, formatKhr, formatUsd } from "@/lib/format";
import { formatShopDateTime } from "@/lib/phnom-penh-time";

/** An order's payments, oldest first, then what is paid and what is left. */
export function PaymentsCard({ order }: { order: OrderPayments }) {
  const { label, tone } = paymentStatuses[order.paymentStatus];
  const [isRecording, setIsRecording] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  // A refused payment that may already be in the list, until the form is opened again.
  const [changedNotice, setChangedNotice] = useState<ProblemNotice>();
  const noticeRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const recordRef = useRef<HTMLButtonElement>(null);
  // A cancelled order never collects the rest, but an expired one can be reactivated.
  const showsLeftToPay = order.orderStatus !== "cancelled";
  const hasLeftToPay = showsLeftToPay && order.leftToPayKhr !== "0";

  const openForm = () => {
    setSavedMessage("");
    setChangedNotice(undefined);
    setIsRecording(true);
  };

  const handlePaymentsChanged = (notice: ProblemNotice) => {
    setIsRecording(false);
    setChangedNotice(notice);
  };

  const handleSaved = (saved: OrderPayments) => {
    setIsRecording(false);
    setSavedMessage(`Payment saved. ${formatUsd(saved.leftToPay)} left to pay.`);
  };

  return (
    <Card>
      <CardHeader className="flex items-center justify-between border-b border-line px-4 md:px-5">
        <h2 ref={titleRef} tabIndex={-1} className="type-section-title text-ink outline-none">
          Payments
        </h2>
        <Badge tone={tone}>{label}</Badge>
      </CardHeader>
      <p role="status" className="sr-only">
        {savedMessage}
      </p>
      {/* Outside `acceptsPayments`: a reload that turns it off must not take the message away. */}
      <RecordPaymentDialog
        open={isRecording}
        order={order}
        onOpenChange={setIsRecording}
        onSaved={handleSaved}
        onPaymentsChanged={handlePaymentsChanged}
        // The message first, so it isn't missed. The button is gone once the order is paid.
        returnFocusTo={() => noticeRef.current ?? recordRef.current ?? titleRef.current}
      />
      {changedNotice && (
        <div
          ref={noticeRef}
          tabIndex={-1}
          role="group"
          aria-label={changedNotice.title}
          // The closing dialog gives it the focus without scrolling to it.
          onFocus={({ currentTarget }) => currentTarget.scrollIntoView({ block: "nearest" })}
          // The scroll margin keeps it clear of the phone's tab bar.
          className="m-4 scroll-my-16 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring md:m-5"
        >
          <ErrorSummary notice={changedNotice} />
        </div>
      )}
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
          {showsLeftToPay && (
            <LeftToPay leftToPay={order.leftToPay} leftToPayKhr={order.leftToPayKhr} />
          )}
        </dl>
        {hasLeftToPay && (
          <p className="type-caption text-pretty text-ink-muted md:text-right">
            At {formatCount(order.exchangeRate)} riel per dollar, the rate when the order was saved
          </p>
        )}
      </div>
      {order.acceptsPayments && (
        <CardFooter className="px-4 md:px-5">
          <Button ref={recordRef} variant="secondary" className="max-md:w-full" onClick={openForm}>
            <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
            Record payment
          </Button>
        </CardFooter>
      )}
      {order.orderStatus === "expired" && hasLeftToPay && (
        <CardFooter className="justify-start px-4 md:px-5">
          The hold has ended. Reactivate the order first, then record the payment.
        </CardFooter>
      )}
    </Card>
  );
}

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
