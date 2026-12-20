import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListProductLinksQueryKey,
  problemNotice,
  useMarkProductLinkNotCurrent,
  type FormFieldError,
  type ProblemNotice,
  type ProductLink,
} from "@solid-tech/api-client";
import { MarkProductLinkNotCurrentRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@solid-tech/ui/components/dialog";
import { ErrorSummary, type ErrorSummaryItem } from "@solid-tech/ui/components/error-summary";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@solid-tech/ui/components/field";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { ExternalLinkIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import {
  formatChinaPlatform,
  formatDisplayUrl,
  isHttpUrl,
} from "@/features/receiving/platform-labels";

const markLinkNotCurrentFormSchema = MarkProductLinkNotCurrentRequest.extend({
  reason: z
    .string()
    .trim()
    .min(1, "Enter why you stopped using this link.")
    .max(200, "Enter a reason of up to 200 characters."),
});

type MarkLinkNotCurrentFormValues = z.infer<typeof markLinkNotCurrentFormSchema>;

const inputIds: Record<string, string> = {
  reason: "mark-link-not-current-reason",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function MarkLinkNotCurrentDialog({
  open,
  link,
  caption,
  productId,
  onOpenChange,
}: {
  open: boolean;
  link: ProductLink | null;
  caption: string;
  productId: number;
  onOpenChange: (open: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<MarkLinkNotCurrentFormValues>({
    resolver: zodResolver(markLinkNotCurrentFormSchema),
    defaultValues: { reason: "" },
  });

  useEffect(() => {
    if (open) {
      form.reset({ reason: "" });
      setSummary({});
    }
  }, [open, form]);

  const markNotCurrentMutation = useMarkProductLinkNotCurrent({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListProductLinksQueryKey(productId) });
        onOpenChange(false);
      },
      onError: (error) => {
        const fields = applyFieldErrors(error, form.setError);
        setSummary(
          fields.length > 0
            ? { items: toSummary(fields) }
            : { notice: problemNotice(error, "form") },
        );
      },
    },
  });

  const submitForm = form.handleSubmit((values) => {
    if (!link) return;
    setSummary({});
    markNotCurrentMutation.mutate({
      productId,
      linkId: link.id,
      data: { reason: values.reason.trim() },
    });
  });

  const { errors } = form.formState;
  const isPending = markNotCurrentMutation.isPending;

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        initialFocus={(type) => type === "touch" || document.getElementById(inputIds.reason)}
      >
        <DialogHeader>
          <DialogTitle>Mark this link not current</DialogTitle>
        </DialogHeader>

        {link && (
          <form noValidate onSubmit={submitForm} className="flex flex-col gap-5">
            <div className="flex flex-col gap-1 rounded-md bg-surface-sunken px-4 py-3">
              <span className="type-label text-ink">{formatChinaPlatform(link.platform)}</span>
              <div className="min-w-0">
                {isHttpUrl(link.url) ? (
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="type-body-sm break-all text-primary underline-offset-4 hover:underline"
                  >
                    {formatDisplayUrl(link.url)}
                    <ExternalLinkIcon
                      className="ml-1 inline size-4 align-text-bottom"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                  </a>
                ) : (
                  <span className="type-body-sm break-all text-ink-muted">
                    {formatDisplayUrl(link.url)}
                  </span>
                )}
              </div>
              <p className="type-caption text-pretty wrap-break-word text-ink-muted">{caption}</p>
            </div>

            <ErrorSummary {...summary}>
              {summary.notice?.kind === "offline" && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => void submitForm()}
                >
                  Try again
                </Button>
              )}
            </ErrorSummary>

            <FieldGroup>
              <Field data-invalid={!!errors.reason}>
                <FieldLabel htmlFor={inputIds.reason}>Reason</FieldLabel>
                <Textarea
                  id={inputIds.reason}
                  rows={3}
                  placeholder="Like out of stock or price up"
                  disabled={isPending}
                  aria-invalid={!!errors.reason}
                  {...form.register("reason")}
                />
                <FieldDescription>
                  Required. Shown under the link with your name and the date.
                </FieldDescription>
                <FieldError errors={[errors.reason]} />
              </Field>
            </FieldGroup>

            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isPending}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} aria-busy={isPending}>
                {isPending ? "Saving…" : "Mark not current"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
