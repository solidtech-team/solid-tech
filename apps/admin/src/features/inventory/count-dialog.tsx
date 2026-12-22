import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetVariantStockQueryOptions,
  problemNotice,
  problemOf,
  useCorrectStockCount,
  type FormFieldError,
  type ProblemNotice,
  type StockItem,
  type StockMovement,
} from "@solid-tech/api-client";
import { CorrectStockCountRequest } from "@solid-tech/api-client/zod";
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
import { ArrowRightIcon, TriangleAlertIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { useController, useForm } from "react-hook-form";
import * as z from "zod";
import { formatCount } from "@/lib/format";

const countFormSchema = CorrectStockCountRequest.pick({ countedQuantity: true }).extend({
  countedQuantity: z.int("Enter how many you counted.").min(0),
  note: z
    .string()
    .trim()
    .min(1, "Enter why the count is different.")
    .max(200, "Enter a note of up to 200 characters."),
});

const inputIds: Record<string, string> = {
  countedQuantity: "stock-count-quantity",
  note: "stock-count-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

type CorrectCountMutation = ReturnType<typeof useCorrectStockCount>;

/** Sets the stock on hand to what was counted on the shelf (business-flow, Stock ledger). */
export function CountDialog({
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
  const correctCountMutation = useCorrectStockCount();
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen, eventDetails) => {
        if (!nextOpen && correctCountMutation.isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      {/* Not on touch, where the keyboard would cover the dialog. */}
      <DialogContent
        initialFocus={(type) =>
          type === "touch" || document.getElementById(inputIds.countedQuantity!)
        }
      >
        <DialogHeader>
          <DialogTitle>Correct the count</DialogTitle>
          <DialogDescription translate="no">
            {[item.productName, item.variantLabel].filter(Boolean).join(" / ")}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each time it opens it starts from the current number. */}
        <CountForm
          item={item}
          mutation={correctCountMutation}
          onCancel={() => onOpenChange(false)}
          onSaved={onSaved}
        />
      </DialogContent>
    </Dialog>
  );
}

function CountForm({
  item,
  mutation,
  onCancel,
  onSaved,
}: {
  item: StockItem;
  mutation: CorrectCountMutation;
  onCancel: () => void;
  onSaved: (movement: StockMovement) => void;
}) {
  const queryClient = useQueryClient();
  // The numbers the person is counting against. A refresh behind the dialog doesn't change them;
  // the API answers STOCK_CHANGED instead, and only then does the person get the new ones.
  const [seen, setSeen] = useState({ onHand: item.onHand, reserved: item.reserved });
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const form = useForm({
    resolver: zodResolver(countFormSchema),
    defaultValues: { countedQuantity: item.onHand, note: "" },
  });
  const counted = useController({ control: form.control, name: "countedQuantity" }).field;
  const { errors } = form.formState;

  const handleError = async (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    if (fields.length > 0) {
      setSummary({ items: toSummary(fields) });
      return;
    }
    if (problemOf(error)?.code !== "STOCK_CHANGED") {
      setSummary({ notice: problemNotice(error, "form") });
      return;
    }
    setIsRefreshing(true);
    try {
      const { onHand, reserved } = await queryClient.fetchQuery({
        ...getGetVariantStockQueryOptions(item.variantId),
        staleTime: 0,
      });
      setSeen({ onHand, reserved });
      // Whatever changed the stock also belongs in the list and the history behind the dialog.
      void queryClient.invalidateQueries();
      setSummary({ notice: problemNotice(error, "form") });
    } catch (refreshError) {
      setSummary({ notice: problemNotice(refreshError, "form") });
    } finally {
      setIsRefreshing(false);
    }
  };

  const isPending = mutation.isPending || isRefreshing;
  const submitForm = form.handleSubmit((values) => {
    // Enter in a field gets here even while the button is off.
    if (isPending || values.countedQuantity === seen.onHand) return;
    setSummary({});
    mutation.mutate(
      { variantId: item.variantId, data: { ...values, onHandSeen: seen.onHand } },
      { onSuccess: onSaved, onError: (error) => void handleError(error) },
    );
  });

  // The stepper gives null while the input is empty.
  const countedQuantity = counted.value as number | null;
  const isUnchanged = countedQuantity === null || countedQuantity === seen.onHand;

  return (
    <form noValidate onSubmit={submitForm} className="flex flex-col gap-4">
      <ErrorSummary {...summary}>
        {summary.notice?.kind === "offline" && (
          <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
            Try again
          </Button>
        )}
      </ErrorSummary>

      <Field data-invalid={!!errors.countedQuantity}>
        <FieldLabel htmlFor={inputIds.countedQuantity}>You counted</FieldLabel>
        <CountStepper
          id={inputIds.countedQuantity!}
          ref={counted.ref}
          value={countedQuantity}
          onValueChange={counted.onChange}
          onBlur={counted.onBlur}
          // After Base UI's own handler, which puts the caret at the end.
          onFocus={({ currentTarget }) => queueMicrotask(() => currentTarget.select())}
          readOnly={isPending}
          aria-invalid={!!errors.countedQuantity}
          aria-describedby="stock-count-help"
        />
        <FieldDescription id="stock-count-help" className="tabular-nums">
          In the system: {formatCount(seen.onHand)}
          {seen.reserved > 0 &&
            ` (${formatCount(seen.reserved)} reserved). Reserved units are still on the shelf, so count them`}
          . Don’t count items set aside for a paid order.
        </FieldDescription>
        <FieldError errors={[errors.countedQuantity]} />
      </Field>

      <Field data-invalid={!!errors.note}>
        <FieldLabel htmlFor={inputIds.note}>Note</FieldLabel>
        <Textarea
          id={inputIds.note}
          rows={2}
          placeholder="Like 1 missing after Sunday count"
          readOnly={isPending}
          aria-invalid={!!errors.note}
          aria-describedby="stock-count-note-help"
          onKeyDown={saveOnEnter}
          {...form.register("note")}
        />
        <FieldDescription id="stock-count-note-help">
          Required. Admins see every correction.
        </FieldDescription>
        <FieldError errors={[errors.note]} />
      </Field>

      <div className="flex flex-col gap-3">
        <CountResult onHand={seen.onHand} counted={countedQuantity} />
        {countedQuantity !== null && !isUnchanged && countedQuantity < seen.reserved && (
          <Callout tone="warning">
            <TriangleAlertIcon strokeWidth={2} aria-hidden="true" />
            <CalloutTitle>
              That’s fewer than the {formatCount(seen.reserved)} reserved.
            </CalloutTitle>
            <CalloutDescription>
              {countedQuantity === 0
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
        {/* Stays focusable while it saves, and the inputs above are read-only instead of disabled,
            so a refused save leaves a keyboard user where they were. */}
        <Button
          type="submit"
          disabled={isPending || isUnchanged}
          focusableWhenDisabled
          aria-busy={isPending}
        >
          {isPending ? "Saving…" : "Save correction"}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Enter saves from the note too, which is one or two sentences. Shift+Enter is a new line. */
function saveOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

/** What saving will do, or why Save is off. */
function CountResult({ onHand, counted }: { onHand: number; counted: number | null }) {
  const change = (counted ?? 0) - onHand;
  return (
    <div
      role="status"
      className="flex min-h-12 items-center justify-between gap-3 rounded-md bg-surface-sunken px-4 py-3 type-body-sm text-ink tabular-nums"
    >
      {counted === null ? (
        "Enter how many you counted."
      ) : change === 0 ? (
        "Same as the system, so there’s nothing to save."
      ) : (
        <>
          <span className="flex items-center gap-2 type-label">
            <span className="sr-only">Stock goes from</span>
            {formatCount(onHand)}
            <ArrowRightIcon className="size-4 text-ink-muted" strokeWidth={2} aria-hidden="true" />
            <span className="sr-only">to</span>
            {formatCount(counted)}
          </span>
          <span>
            {formatCount(Math.abs(change))} {change < 0 ? "fewer" : "more"}
          </span>
        </>
      )}
    </div>
  );
}
