import {
  getGetBatchQueryKey,
  getListBatchesQueryKey,
  problemNotice,
  useSendBatch,
  type BatchDetail,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary } from "@solid-tech/ui/components/error-summary";
import { Field, FieldDescription, FieldError, FieldLabel } from "@solid-tech/ui/components/field";
import { Input } from "@solid-tech/ui/components/input";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { todayPhnomPenhIso } from "@/features/receiving/batch-labels";

/** 480px dialog for marking a collecting batch as sent with a date (business-flow, step 4). */
export function SendBatchDialog({
  batch,
  open,
  onOpenChange,
}: {
  batch: BatchDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [sentOn, setSentOn] = useState(todayPhnomPenhIso);
  const [dateError, setDateError] = useState<string | null>(null);
  const [notice, setNotice] = useState<ProblemNotice | undefined>();

  useEffect(() => {
    if (open) {
      setSentOn(todayPhnomPenhIso());
      setDateError(null);
      setNotice(undefined);
    }
  }, [open]);

  const sendMutation = useSendBatch({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetBatchQueryKey(batch.id) }),
          queryClient.invalidateQueries({ queryKey: getListBatchesQueryKey() }),
        ]);
        onOpenChange(false);
      },
      onError: (error) => {
        setNotice(problemNotice(error, "form"));
      },
    },
  });

  const submitSend = () => {
    setNotice(undefined);
    if (!sentOn) {
      setDateError("Enter the date the forwarder sent this batch.");
      return;
    }
    setDateError(null);
    sendMutation.mutate({ id: batch.id, data: { sentOn } });
  };

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && sendMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark {batch.batchCode} as sent?</DialogTitle>
        </DialogHeader>

        <div className="flex flex-col gap-4">
          <ErrorSummary notice={notice} />

          <p className="type-body-sm text-pretty text-ink-muted">
            Once marked sent, staff will see {batch.batchCode} ({batch.forwarderName}) in receiving
            so they can record arriving boxes.
          </p>

          <Field data-invalid={!!dateError}>
            <FieldLabel htmlFor="send-batch-date">Sent date</FieldLabel>
            <Input
              id="send-batch-date"
              type="date"
              value={sentOn}
              aria-invalid={!!dateError}
              onChange={(event) => {
                setSentOn(event.target.value);
                if (dateError) setDateError(null);
              }}
            />
            <FieldDescription>
              When the forwarder dispatched this batch from China.
            </FieldDescription>
            {dateError && <FieldError errors={[{ message: dateError }]} />}
          </Field>
        </div>

        <DialogFooter>
          <DialogClose
            render={<Button type="button" variant="secondary" disabled={sendMutation.isPending} />}
          >
            Cancel
          </DialogClose>
          <Button
            type="button"
            disabled={sendMutation.isPending}
            aria-busy={sendMutation.isPending}
            onClick={submitSend}
          >
            {sendMutation.isPending ? "Saving…" : "Mark sent"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
