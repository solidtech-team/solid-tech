import {
  getGetChinaOrderQueryKey,
  getListChinaOrdersQueryKey,
  getListCnyTopupsQueryKey,
  problemNotice,
  useCancelChinaOrder,
  type ChinaOrderDetail,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary } from "@solid-tech/ui/components/error-summary";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { formatCny } from "@/lib/format";

/** Destructive alertdialog for cancelling a refunded China order (business-flow, step 3). */
export function ChinaOrderCancelDialog({
  order,
  open,
  onOpenChange,
}: {
  order: ChinaOrderDetail;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<ProblemNotice | undefined>();

  useEffect(() => {
    if (open) setNotice(undefined);
  }, [open]);

  const cancelMutation = useCancelChinaOrder({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getGetChinaOrderQueryKey(order.id) });
        void queryClient.invalidateQueries({ queryKey: getListChinaOrdersQueryKey() });
        void queryClient.invalidateQueries({ queryKey: getListCnyTopupsQueryKey() });
        onOpenChange(false);
      },
      onError: (error) => {
        setNotice(problemNotice(error, "form"));
      },
    },
  });

  const isSubmitting = cancelMutation.isPending;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (!next && isSubmitting ? undefined : onOpenChange(next))}
    >
      <DialogContent role="alertdialog" showCloseButton={!isSubmitting}>
        <DialogHeader>
          <DialogTitle>Cancel China order?</DialogTitle>
          <DialogDescription>
            Order <span className="font-semibold text-ink">{order.platformOrderNo}</span> will be
            marked cancelled and{" "}
            <span className="font-semibold text-ink tabular-nums">{formatCny(order.totalCny)}</span>{" "}
            will return to the Alipay CNY balance. Use this when the order was cancelled and
            refunded on the platform.
          </DialogDescription>
        </DialogHeader>

        {notice && <ErrorSummary notice={notice} />}

        <DialogFooter>
          <Button
            type="button"
            variant="secondary"
            disabled={isSubmitting}
            onClick={() => onOpenChange(false)}
          >
            Keep order
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={isSubmitting}
            onClick={() => {
              setNotice(undefined);
              cancelMutation.mutate({ id: order.id });
            }}
          >
            {isSubmitting ? "Cancelling…" : "Cancel order"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
