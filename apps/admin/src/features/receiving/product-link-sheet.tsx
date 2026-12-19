import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListProductLinksQueryKey,
  problemNotice,
  useCreateProductLink,
  type FormFieldError,
  type ProblemNotice,
  type ProductVariantSummary,
} from "@solid-tech/api-client";
import { CreateProductLinkRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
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
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { formatVariantChoice } from "@/features/receiving/platform-labels";
import { PlatformSegmentedControl } from "@/features/receiving/platform-segmented-control";

const productLinkFormSchema = CreateProductLinkRequest.pick({ platform: true }).extend({
  url: z
    .string()
    .trim()
    .min(1, "Enter a URL.")
    .max(1000, "Enter a URL of up to 1,000 characters.")
    .regex(/^https?:\/\/\S+$/, "Start the URL with http:// or https:// with no spaces."),
  variantId: z.string(),
  note: z.string().max(1000, "Enter a note of up to 1,000 characters."),
});

type ProductLinkFormValues = z.infer<typeof productLinkFormSchema>;

const inputIds: Record<string, string> = {
  platform: "product-link-platform",
  url: "product-link-url",
  variantId: "product-link-variant",
  note: "product-link-note",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

export function ProductLinkSheet({
  open,
  onOpenChange,
  productId,
  productName,
  variants,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  productId: number;
  productName: string;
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
      note: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        platform: "pinduoduo",
        url: "",
        variantId: "",
        note: "",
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
    const cleanNote = values.note.trim();
    createMutation.mutate({
      productId,
      data: {
        platform: values.platform,
        url: values.url.trim(),
        variantId: values.variantId === "" ? null : Number(values.variantId),
        note: cleanNote === "" ? null : cleanNote,
      },
    });
  });

  const { errors } = form.formState;
  const isPending = createMutation.isPending;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>Add product link</SheetTitle>
        </SheetHeader>

        <form
          id="add-product-link-form"
          noValidate
          onSubmit={submitForm}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex-1 overflow-y-auto p-6">
            <div className="flex flex-col gap-6">
              <p className="type-body-sm text-pretty text-ink-muted">
                Save the Pinduoduo, Taobao or 1688 store link for{" "}
                <span className="font-medium text-ink">{productName}</span>. Store names are not
                stored.
              </p>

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
                <Field data-invalid={!!errors.platform}>
                  <FieldLabel id="product-link-platform-label">Platform</FieldLabel>
                  <Controller
                    control={form.control}
                    name="platform"
                    render={({ field }) => (
                      <PlatformSegmentedControl
                        id={inputIds.platform}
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
                  <FieldLabel htmlFor={inputIds.url}>URL</FieldLabel>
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
                  <FieldLabel htmlFor={inputIds.variantId}>Variant (Optional)</FieldLabel>
                  <Select
                    id={inputIds.variantId}
                    aria-invalid={!!errors.variantId}
                    disabled={isPending}
                    {...form.register("variantId")}
                  >
                    <option value="">Whole product</option>
                    {variants.map((variant) => (
                      <option key={variant.id} value={String(variant.id)}>
                        {formatVariantChoice(variant, variants.length)}
                      </option>
                    ))}
                  </Select>
                  <FieldDescription>
                    Leave as Whole product unless this link is only for one variant.
                  </FieldDescription>
                  <FieldError errors={[errors.variantId]} />
                </Field>

                <Field data-invalid={!!errors.note}>
                  <FieldLabel htmlFor={inputIds.note}>Note (Optional)</FieldLabel>
                  <Textarea
                    id={inputIds.note}
                    rows={3}
                    placeholder="e.g. Backup store when main store is out of stock"
                    aria-invalid={!!errors.note}
                    {...form.register("note")}
                  />
                  <FieldError errors={[errors.note]} />
                </Field>
              </FieldGroup>
            </div>
          </div>

          <SheetFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={isPending}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isPending} aria-busy={isPending}>
              {isPending ? "Saving…" : "Save link"}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
