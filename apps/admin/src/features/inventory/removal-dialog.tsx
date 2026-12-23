import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetVariantStockQueryOptions,
  getListStockMovementsQueryOptions,
  problemNotice,
  problemOf,
  useRecordStockRemoval,
  type FormFieldError,
  type RecordStockRemovalRequest as RemovalRequest,
  type ProblemNotice,
  type StockItem,
  type StockMovement,
  type StockRemovalReason,
} from "@solid-tech/api-client";
import { RecordStockRemovalRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import { CountStepper } from "@solid-tech/ui/components/count-stepper";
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
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { TriangleAlertIcon } from "lucide-react";
import { useRef, useState, type RefObject } from "react";
import { Controller, useController, useForm } from "react-hook-form";
import * as z from "zod";
import { SegmentedControl } from "@/components/segmented-control";
import { saveOnEnter, StockChangeResult } from "@/features/inventory/stock-change-parts";
import { movementReasons } from "@/features/inventory/movement-labels";
import { formatCount } from "@/lib/format";
import { useStaffSession } from "@/lib/staff-session";

const REASON_OPTIONS: ReadonlyArray<{ value: StockRemovalReason; label: string }> = [
  { value: "damaged", label: "Damaged" },
  { value: "gift", label: "Gift" },
];

const removalFormSchema = RecordStockRemovalRequest.pick({ reason: true }).extend({
  quantity: z.int("Enter how many.").min(1, "Enter 1 or more."),
  note: z
    .string()
    .trim()
    .min(1, "Enter what happened.")
    .max(200, "Enter a note of up to 200 characters."),
});

const inputIds: Record<string, string> = {
  reason: "stock-removal-reason",
  quantity: "stock-removal-quantity",
  note: "stock-removal-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

type RemovalMutation = ReturnType<typeof useRecordStockRemoval>;

/** Takes units that broke or were given away out of stock, for admins (business-flow, Stock ledger). */
export function RemovalDialog({
  open,
  item,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  item: StockItem;
  onOpenChange: (open: boolean) => void;
  onSaved: (movement: StockMovement) => void;
}) {
  const removalMutation = useRecordStockRemoval();
  // A save whose answer never came, so it may have been saved after all. Kept here, where it
  // outlives the form, so a person who cancels and comes back is still asked about it.
  const unanswered = useRef<RemovalRequest | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen && removalMutation.isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      {/* Not on touch, where the keyboard would cover the dialog. */}
      <DialogContent
        initialFocus={(type) => type === "touch" || document.getElementById(inputIds.quantity!)}
      >
        <DialogHeader>
          <DialogTitle>Record damage or gift</DialogTitle>
          <DialogDescription translate="no">
            {[item.productName, item.variantLabel].filter(Boolean).join(" / ")}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each time it opens it starts from the current numbers. */}
        <RemovalForm
          item={item}
          mutation={removalMutation}
          unanswered={unanswered}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      </DialogContent>
    </Dialog>
  );
}

function RemovalForm({
  item,
  mutation,
  unanswered,
  onCancel,
  onSaved,
}: {
  item: StockItem;
  mutation: RemovalMutation;
  unanswered: RefObject<RemovalRequest | null>;
  onCancel: () => void;
  onSaved: (movement: StockMovement) => void;
}) {
  const queryClient = useQueryClient();
  const { fullName } = useStaffSession();
  // The numbers the person decided against. A refresh behind the dialog doesn't change them;
  // the API refuses instead, and only then does the person get the new ones.
  const [seen, setSeen] = useState({
    onHand: item.onHand,
    reserved: item.reserved,
    available: item.available,
  });
  const [isRefreshing, setIsRefreshing] = useState(false);
  // A save whose answer was lost turned out saved, while this dialog still showed the numbers
  // from before it: what is on screen now may be that change edited, or another one.
  const [earlierSaved, setEarlierSaved] = useState<StockMovement | null>(null);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const form = useForm({
    resolver: zodResolver(removalFormSchema),
    defaultValues: { reason: "damaged" as StockRemovalReason, quantity: 1, note: "" },
  });
  const quantityField = useController({ control: form.control, name: "quantity" }).field;
  const reason = form.watch("reason");
  const { errors } = form.formState;

  /**
   * The movement a save whose answer never came made, if it did. A removal sends a difference, so
   * sending it again would take the units out twice.
   */
  const findUnansweredSave = async (sent: RemovalRequest) => {
    const { items } = await queryClient.fetchQuery({
      ...getListStockMovementsQueryOptions(item.variantId, { page: 0, size: 20 }),
      staleTime: 0,
    });
    return items.find(
      (movement) =>
        movement.reason === sent.reason &&
        movement.quantityChange === -sent.quantity &&
        movement.stockAfter === sent.onHandSeen - sent.quantity &&
        movement.note === sent.note &&
        movement.createdByName === fullName,
    );
  };

  const refreshSeen = async () => {
    const { onHand, reserved, available } = await queryClient.fetchQuery({
      ...getGetVariantStockQueryOptions(item.variantId),
      staleTime: 0,
    });
    setSeen({ onHand, reserved, available });
    void queryClient.invalidateQueries();
  };

  const handleError = async (error: unknown, sent: RemovalRequest) => {
    const notice = problemNotice(error, "form");
    if (notice.kind === "offline") {
      unanswered.current ??= sent;
      // Once the connection is back, the page shows what really happened.
      void queryClient.invalidateQueries();
    }
    const fields = applyFieldErrors(error, form.setError);
    if (fields.length > 0) {
      setSummary({ items: toSummary(fields) });
      return;
    }
    const code = problemOf(error)?.code;
    if (code !== "STOCK_CHANGED" && code !== "INSUFFICIENT_STOCK") {
      setSummary({ notice });
      return;
    }
    // Either way the numbers on screen are old: the stock or its reservations changed.
    setIsRefreshing(true);
    try {
      await refreshSeen();
      setSummary({ notice });
    } catch (refreshError) {
      setSummary({ notice: problemNotice(refreshError, "form") });
    } finally {
      setIsRefreshing(false);
    }
  };

  // A damaged unit is gone from the shelf, reserved or not; a gift is a choice, so it can only
  // use what isn't held for an order.
  const limit = reason === "gift" ? seen.available : seen.onHand;
  // The stepper gives null while the input is empty.
  const quantity = quantityField.value as number | null;
  const blocked =
    quantity === null || quantity < 1
      ? "Enter how many to take out."
      : quantity > limit
        ? limitNotice(reason, limit, seen.reserved)
        : undefined;

  const isPending = mutation.isPending || isRefreshing;
  const submitForm = form.handleSubmit(async (values) => {
    // Enter in a field gets here even while the button is off.
    if (isPending || blocked) return;
    setSummary({});
    setEarlierSaved(null);
    // Ask about the earlier save first; it is forgotten only once the answer is known.
    const earlier = unanswered.current;
    if (earlier) {
      setIsRefreshing(true);
      try {
        const saved = await findUnansweredSave(earlier);
        unanswered.current = null;
        if (saved) {
          void queryClient.invalidateQueries();
          const isTheSameChange =
            values.reason === earlier.reason &&
            values.quantity === earlier.quantity &&
            values.note === earlier.note;
          if (isTheSameChange) {
            onSaved(saved);
            return;
          }
          // Opened after the page showed that save, this is another change: it goes on below.
          if (seen.onHand === earlier.onHandSeen) {
            setEarlierSaved(saved);
            await refreshSeen();
            return;
          }
        }
      } catch (lookupError) {
        setSummary({ notice: problemNotice(lookupError, "form") });
        return;
      } finally {
        setIsRefreshing(false);
      }
    }
    const sent = { ...values, onHandSeen: seen.onHand };
    mutation.mutate(
      { variantId: item.variantId, data: sent },
      {
        onSuccess: (movement) => {
          unanswered.current = null;
          onSaved(movement);
        },
        onError: (error) => void handleError(error, sent),
      },
    );
  });

  return (
    <form noValidate onSubmit={submitForm} className="flex flex-col gap-4">
      {/* Read out at once, like a refused save: nothing was sent this time. */}
      {earlierSaved && (
        <Callout tone="warning" role="alert">
          <TriangleAlertIcon strokeWidth={2} aria-hidden="true" />
          <CalloutTitle>Your earlier change was saved.</CalloutTitle>
          <CalloutDescription>
            {movementReasons[earlierSaved.reason].label}:{" "}
            {formatCount(-earlierSaved.quantityChange)} taken out of stock. Save this one too only
            if it’s another change.
          </CalloutDescription>
        </Callout>
      )}
      <ErrorSummary {...summary}>
        {summary.notice?.kind === "offline" && (
          <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
            Try again
          </Button>
        )}
      </ErrorSummary>

      <Field>
        <FieldLabel id="stock-removal-reason-label">Why</FieldLabel>
        <Controller
          control={form.control}
          name="reason"
          render={({ field }) => (
            <SegmentedControl
              id={inputIds.reason}
              options={REASON_OPTIONS}
              labelledBy="stock-removal-reason-label"
              value={field.value}
              onChange={field.onChange}
              disabled={isPending}
            />
          )}
        />
        {reason === "gift" && (
          <FieldDescription>
            A gift inside a sale goes on the order as a free item instead.
          </FieldDescription>
        )}
      </Field>

      <Field data-invalid={!!errors.quantity}>
        <FieldLabel htmlFor={inputIds.quantity}>How many</FieldLabel>
        <CountStepper
          id={inputIds.quantity!}
          ref={quantityField.ref}
          value={quantity}
          onValueChange={quantityField.onChange}
          onBlur={quantityField.onBlur}
          // After Base UI's own handler, which puts the caret at the end.
          onFocus={({ currentTarget }) => queueMicrotask(() => currentTarget.select())}
          readOnly={isPending}
          aria-invalid={!!errors.quantity}
          aria-describedby="stock-removal-quantity-help"
        />
        <FieldDescription id="stock-removal-quantity-help" className="tabular-nums">
          {reason === "gift"
            ? `Up to ${formatCount(seen.available)}`
            : `Up to ${formatCount(seen.onHand)} on hand`}
          {seen.reserved > 0 && ` (${formatCount(seen.reserved)} reserved for website orders)`}.
        </FieldDescription>
        <FieldError errors={[errors.quantity]} />
      </Field>

      <Field data-invalid={!!errors.note}>
        <FieldLabel htmlFor={inputIds.note}>What happened?</FieldLabel>
        <Textarea
          id={inputIds.note}
          rows={2}
          placeholder={
            reason === "gift" ? "Like giveaway at the school fair" : "Like dropped while unboxing"
          }
          readOnly={isPending}
          aria-invalid={!!errors.note}
          aria-describedby="stock-removal-note-help"
          onKeyDown={saveOnEnter}
          {...form.register("note")}
        />
        <FieldDescription id="stock-removal-note-help">
          Required. Made a mistake? Fix it with a count correction.
        </FieldDescription>
        <FieldError errors={[errors.note]} />
      </Field>

      <div className="flex flex-col gap-3">
        <StockChangeResult from={seen.onHand} to={seen.onHand - (quantity ?? 0)} notice={blocked} />
        {!blocked && quantity !== null && quantity > seen.available && (
          <Callout tone="warning">
            <TriangleAlertIcon strokeWidth={2} aria-hidden="true" />
            <CalloutTitle>That takes units that are reserved.</CalloutTitle>
            <CalloutDescription>
              {seen.onHand - quantity === 0
                ? "You can still save, but nothing is left for the orders holding them."
                : "You can still save. The first customers to pay get the units that are left."}
            </CalloutDescription>
          </Callout>
        )}
      </div>

      <DialogFooter>
        <Button type="button" variant="secondary" disabled={isPending} onClick={onCancel}>
          Cancel
        </Button>
        {/* Focusable while it's off or saving, so a refused save leaves a keyboard user in place. */}
        <Button
          type="submit"
          disabled={isPending || !!blocked}
          focusableWhenDisabled
          aria-busy={isPending}
        >
          {isPending
            ? "Saving…"
            : blocked || quantity === null
              ? "Take out of stock"
              : `Take ${formatCount(quantity)} out of stock`}
        </Button>
      </DialogFooter>
    </form>
  );
}

function limitNotice(reason: StockRemovalReason, limit: number, reserved: number): string {
  if (reason === "damaged") {
    return limit === 0
      ? "There’s nothing on hand."
      : `There are only ${formatCount(limit)} on hand.`;
  }
  if (limit === 0) {
    return reserved > 0 ? "Nothing is available. Every unit is reserved." : "Nothing is available.";
  }
  return reserved > 0
    ? `Only ${formatCount(limit)} can be given. The rest are reserved.`
    : `Only ${formatCount(limit)} can be given.`;
}
