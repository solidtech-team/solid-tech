import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetOrderPaymentsQueryKey,
  getRecordPaymentMutationKey,
  problemNotice,
  problemOf,
  useRecordPayment,
  type Currency,
  type FormFieldError,
  type OrderPayments,
  type ProblemNotice,
  type RecordPaymentMethod,
} from "@solid-tech/api-client";
import { RecordPaymentRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { SegmentedControl } from "@/components/segmented-control";
import { LeftToPay } from "@/features/orders/left-to-pay";
import { paymentMethods } from "@/features/orders/order-labels";
import { cn } from "@/lib/utils";

const METHOD_OPTIONS: ReadonlyArray<{ value: RecordPaymentMethod; label: string }> = [
  { value: "aba", label: paymentMethods.aba },
  { value: "cash", label: paymentMethods.cash },
];

const CURRENCY_OPTIONS: ReadonlyArray<{ value: Currency; label: string }> = [
  { value: "USD", label: "USD" },
  { value: "KHR", label: "KHR" },
];

const isAmount = (value: string) => RecordPaymentRequest.shape.amount.safeParse(value).success;

const paymentFormSchema = RecordPaymentRequest.pick({ method: true, currency: true }).extend({
  amount: z
    .string()
    .trim()
    .min(1, "Enter an amount.")
    .refine(isAmount, "Enter digits only, with up to 2 decimal places.")
    .refine((value) => /[1-9]/.test(value), "Enter an amount above 0."),
});

const inputIds: Record<string, string> = {
  method: "payment-method",
  currency: "payment-currency",
  amount: "payment-amount",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

const isPaymentsChanged = (error: unknown) => problemOf(error)?.code === "PAYMENTS_CHANGED";

type RecordPaymentMutation = ReturnType<typeof useRecordPayment>;

/** Records cash or an ABA transfer for an order (business-flow, Payments and currency). */
export function RecordPaymentDialog({
  open,
  order,
  onOpenChange,
  onSaved,
  onPaymentsChanged,
  returnFocusTo,
}: {
  open: boolean;
  order: OrderPayments;
  onOpenChange: (open: boolean) => void;
  onSaved: (order: OrderPayments) => void;
  /** Nothing was saved and the order's payments are new: the message goes beside their list. */
  onPaymentsChanged: (notice: ProblemNotice) => void;
  returnFocusTo: () => HTMLElement | null;
}) {
  const queryClient = useQueryClient();
  const queryKey = getGetOrderPaymentsQueryKey(order.orderId);
  const recordPaymentMutation = useRecordPayment({
    mutation: {
      // Without a connection it fails and says so, instead of waiting in a dialog that can't close.
      networkMode: "always",
      onSuccess: async (saved) => {
        // An older answer still on its way would put back the list without this payment.
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData(queryKey, saved);
      },
      onError: (error) => {
        // Even without an answer the payment may be saved, so the page always loads again.
        const reload = queryClient.invalidateQueries({ queryKey });
        // This message sends the person to the list, so the list comes first.
        return isPaymentsChanged(error) ? reload : undefined;
      },
    },
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen && recordPaymentMutation.isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent finalFocus={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>Record payment</DialogTitle>
          <DialogDescription translate="no">{order.orderCode}</DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each time it opens it starts from what is left then. */}
        <PaymentForm
          order={order}
          mutation={recordPaymentMutation}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
          onPaymentsChanged={onPaymentsChanged}
        />
      </DialogContent>
    </Dialog>
  );
}

function PaymentForm({
  order,
  mutation,
  onClose,
  onSaved,
  onPaymentsChanged,
}: {
  order: OrderPayments;
  mutation: RecordPaymentMutation;
  onClose: () => void;
  onSaved: (order: OrderPayments) => void;
  onPaymentsChanged: (notice: ProblemNotice) => void;
}) {
  const queryClient = useQueryClient();
  // What was left when the person opened the form, and it never changes here. Were a refresh
  // behind the dialog to change it, saving again after a lost answer would record the same money
  // twice; this way the API answers PAYMENTS_CHANGED.
  const [seen] = useState({ USD: order.leftToPay, KHR: order.leftToPayKhr });
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // On a phone, Save is pressed with the top of the form, where the message goes, out of view.
    if (summary.notice) formRef.current?.scrollIntoView();
  }, [summary.notice]);
  const form = useForm({
    resolver: zodResolver(paymentFormSchema),
    defaultValues: {
      method: "aba" as RecordPaymentMethod,
      currency: "USD" as Currency,
      amount: seen.USD,
    },
  });
  const [method, currency] = form.watch(["method", "currency"]);
  const { errors } = form.formState;
  const isRiel = currency === "KHR";
  const amountHelp = [
    isRiel && "Rounded up to the nearest 100. Change it to what the customer actually paid.",
    method === "cash" && "Record what you keep, not the cash handed over.",
  ]
    .filter(Boolean)
    .join(" ");

  const changeCurrency = (next: Currency) => {
    // Pressing the chosen one again must not replace a typed amount.
    if (next === currency) return;
    form.setValue("currency", next);
    form.setValue("amount", seen[next]);
    form.clearErrors("amount");
  };

  const handleError = (error: unknown) => {
    if (isPaymentsChanged(error)) {
      onPaymentsChanged(problemNotice(error, "form"));
      return;
    }
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const isPending = mutation.isPending;
  const submitForm = form.handleSubmit(
    (values) => {
      // Asked here and not with `isPending`: a second press can come before the screen shows the first.
      if (queryClient.isMutating({ mutationKey: getRecordPaymentMutationKey() }) > 0) return;
      setSummary({});
      mutation.mutate(
        { orderId: order.orderId, data: { ...values, leftToPaySeen: seen.USD } },
        { onSuccess: onSaved, onError: handleError },
      );
    },
    // A wrong amount is a new try too, so the last answer's message goes.
    () => setSummary({}),
  );

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submitForm}
      className="flex scroll-mt-5 flex-col gap-5"
    >
      <ErrorSummary {...summary}>
        {summary.notice?.kind === "offline" && (
          <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
            Try again
          </Button>
        )}
      </ErrorSummary>

      <dl className="flex flex-col gap-1">
        <LeftToPay leftToPay={seen.USD} leftToPayKhr={seen.KHR} />
      </dl>

      <Field>
        <FieldLabel id="payment-method-label">Method</FieldLabel>
        <Controller
          control={form.control}
          name="method"
          render={({ field }) => (
            <SegmentedControl
              id={inputIds.method}
              options={METHOD_OPTIONS}
              labelledBy="payment-method-label"
              value={field.value}
              onChange={field.onChange}
              disabled={isPending}
            />
          )}
        />
        <FieldDescription>
          KHQR scans land in our ABA account, so record them as ABA.
          {method === "aba" &&
            " Check that the money is in the account, not only the customer’s screenshot."}
        </FieldDescription>
      </Field>

      <div className="flex flex-col gap-2">
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <Field>
            <FieldLabel id="payment-currency-label">Currency</FieldLabel>
            <SegmentedControl
              id={inputIds.currency}
              options={CURRENCY_OPTIONS}
              labelledBy="payment-currency-label"
              value={currency}
              onChange={changeCurrency}
              disabled={isPending}
            />
          </Field>
          <Field data-invalid={!!errors.amount}>
            <FieldLabel htmlFor={inputIds.amount}>Amount</FieldLabel>
            <div className="relative">
              <span
                aria-hidden="true"
                className={cn(
                  "pointer-events-none absolute top-1/2 -translate-y-1/2 type-body text-ink-muted",
                  isRiel ? "right-3" : "left-3",
                )}
              >
                {isRiel ? "៛" : "$"}
              </span>
              <Input
                id={inputIds.amount}
                inputMode="decimal"
                autoComplete="off"
                className={cn("text-right tabular-nums", isRiel ? "pr-8" : "pl-8")}
                readOnly={isPending}
                aria-invalid={!!errors.amount}
                aria-describedby={amountHelp ? "payment-amount-help" : undefined}
                {...form.register("amount")}
              />
            </div>
            <FieldError errors={[errors.amount]} />
          </Field>
        </div>
        {amountHelp && <FieldDescription id="payment-amount-help">{amountHelp}</FieldDescription>}
      </div>

      <DialogFooter>
        <Button type="button" variant="secondary" disabled={isPending} onClick={onClose}>
          Cancel
        </Button>
        {/* Stays focusable while it saves, and the amount is read-only instead of disabled, so a
            refused save leaves a keyboard user where they were. */}
        <Button type="submit" disabled={isPending} focusableWhenDisabled aria-busy={isPending}>
          {isPending ? "Saving…" : "Save payment"}
        </Button>
      </DialogFooter>
    </form>
  );
}
