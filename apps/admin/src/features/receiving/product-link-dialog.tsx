import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListProductLinksQueryKey,
  problemNotice,
  problemOf,
  useCreateProductLink,
  type FormFieldError,
  type ProblemNotice,
  type ProductVariantSummary,
} from "@solid-tech/api-client";
import { CreateProductLinkRequest } from "@solid-tech/api-client/zod";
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
import { Input } from "@solid-tech/ui/components/input";
import { Select } from "@solid-tech/ui/components/select";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { SegmentedControl } from "@/components/segmented-control";
import { CHINA_PLATFORM_OPTIONS, formatVariantChoice } from "@/features/receiving/platform-labels";

const productLinkFormSchema = CreateProductLinkRequest.pick({ platform: true }).extend({
  url: z
    .string()
    .trim()
    .min(1, "Enter a link.")
    .max(1000, "Enter a link of up to 1,000 characters.")
    .regex(/^https?:\/\/\S+$/, "Start the link with http:// or https:// with no spaces."),
  variantId: z.string(),
});

type ProductLinkFormValues = z.infer<typeof productLinkFormSchema>;

const inputIds: Record<string, string> = {
  platform: "product-link-platform",
  url: "product-link-url",
  variantId: "product-link-variant",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function ProductLinkDialog({
  open,
  onOpenChange,
  productId,
  variants,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: number;
  variants: ProductVariantSummary[];
}) {
  const queryClient = useQueryClient();
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<ProductLinkFormValues>({
    resolver: zodResolver(productLinkFormSchema),
    defaultValues: {
      platform: "pinduoduo",
      url: "",
      variantId: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        platform: "pinduoduo",
        url: "",
        variantId: "",
      });
      setSummary({});
    }
  }, [open, form]);

  const createMutation = useCreateProductLink({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListProductLinksQueryKey(productId) });
        onOpenChange(false);
      },
      onError: (error) => {
        const code = problemOf(error)?.code;
        if (code === "PRODUCT_LINK_EXISTS" || code === "PRODUCT_LINK_EXISTS_NOT_CURRENT") {
          const notice = problemNotice(error, "form");
          const message =
            code === "PRODUCT_LINK_EXISTS_NOT_CURRENT" && notice.description
              ? `${notice.title} ${notice.description}`
              : notice.title;
          form.setError("url", { type: "server", message }, { shouldFocus: true });
          setSummary({});
          return;
        }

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
    setSummary({});
    createMutation.mutate({
      productId,
      data: {
        platform: values.platform,
        url: values.url.trim(),
        variantId: values.variantId === "" ? null : Number(values.variantId),
      },
    });
  });

  const { errors } = form.formState;
  const isPending = createMutation.isPending;

  const handleOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-130">
        <DialogHeader>
          <DialogTitle>Add link</DialogTitle>
        </DialogHeader>

        <form noValidate onSubmit={submitForm} className="flex flex-col gap-5">
          <ErrorSummary {...summary}>
            {summary.notice?.kind === "offline" && (
              <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
                Try again
              </Button>
            )}
          </ErrorSummary>

          <FieldGroup>
            <Field data-invalid={!!errors.platform}>
              <FieldLabel id="product-link-platform-label">Platform</FieldLabel>
              <Controller
                control={form.control}
                name="platform"
                render={({ field }) => (
                  <SegmentedControl
                    id={inputIds.platform}
                    options={CHINA_PLATFORM_OPTIONS}
                    labelledBy="product-link-platform-label"
                    value={field.value}
                    onChange={field.onChange}
                    disabled={isPending}
                  />
                )}
              />
              <FieldError errors={[errors.platform]} />
            </Field>

            <Field data-invalid={!!errors.url}>
              <FieldLabel htmlFor={inputIds.url}>Link</FieldLabel>
              <Input
                id={inputIds.url}
                type="url"
                inputMode="url"
                placeholder="https://item.taobao.com/item.htm?id=..."
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={!!errors.url}
                {...form.register("url")}
              />
              <FieldDescription>
                Paste the full link (up to 1,000 characters). Keep query parameters like{" "}
                <code>?id=</code> intact.
              </FieldDescription>
              <FieldError errors={[errors.url]} />
            </Field>

            <Field data-invalid={!!errors.variantId}>
              <FieldLabel htmlFor={inputIds.variantId}>Variants</FieldLabel>
              <Select
                id={inputIds.variantId}
                aria-invalid={!!errors.variantId}
                disabled={isPending}
                {...form.register("variantId")}
              >
                <option value="">All variants</option>
                {variants.map((variant) => (
                  <option key={variant.id} value={String(variant.id)}>
                    {formatVariantChoice(variant)}
                  </option>
                ))}
              </Select>
              <FieldDescription>
                Leave as All variants unless this link is only for one variant.
              </FieldDescription>
              <FieldError errors={[errors.variantId]} />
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
              {isPending ? "Adding…" : "Add link"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
