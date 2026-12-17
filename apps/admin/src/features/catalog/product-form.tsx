import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffProductQueryKey,
  getListStaffCategoriesQueryKey,
  getListStaffProductsQueryKey,
  problemNotice,
  useCreateProduct,
  useGetStaffProduct,
  useListStaffCategories,
  useUpdateProduct,
  type Category,
  type FormFieldError,
  type ProblemNotice,
  type ProductDetail,
} from "@solid-tech/api-client";
import { CreateProductRequest, MoneyRegExp } from "@solid-tech/api-client/zod";
import { Button, buttonVariants } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Card, CardContent, CardHeader, CardTitle } from "@solid-tech/ui/components/card";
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
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon, FolderIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { slugPreview } from "@/features/catalog/slug-preview";

const moneyError = "Enter a USD amount like 12.50.";

const productFormSchema = CreateProductRequest.pick({ name: true, description: true }).extend({
  name: z
    .string()
    .trim()
    .min(1, "Enter a product name.")
    .max(150, "Enter a product name of up to 150 characters."),
  categoryId: z.string().min(1, "Pick a category."),
  price: z.string().trim().min(1, "Enter a price.").regex(MoneyRegExp, moneyError),
  warrantyDays: z
    .string()
    .trim()
    .min(1, "Enter warranty days (0 for none).")
    .regex(/^\d+$/, "Enter a whole number of 0 or more.")
    .refine((val) => Number(val) <= 3650, "Enter 3650 days or fewer."),
  flatDeliveryFee: z
    .string()
    .trim()
    .refine((val) => val === "" || MoneyRegExp.test(val), moneyError),
  description: z.string().max(5000, "Enter a description of up to 5000 characters."),
});

type ProductFormValues = z.infer<typeof productFormSchema>;

const inputIds: Record<string, string> = {
  name: "product-name",
  categoryId: "product-category",
  price: "product-price",
  warrantyDays: "product-warranty-days",
  flatDeliveryFee: "product-flat-delivery-fee",
  description: "product-description",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

interface CategoryOption {
  id: number;
  label: string;
}

export function buildActiveCategoryOptions(categories: Category[]): CategoryOption[] {
  const active = categories.filter((c) => c.isActive);
  const byId = new Map(active.map((c) => [c.id, c]));
  const childrenByParent = new Map<number, Category[]>();
  const mains: Category[] = [];
  const orphans: Category[] = [];

  for (const cat of active) {
    if (cat.parentId == null) {
      mains.push(cat);
    } else if (byId.has(cat.parentId)) {
      const list = childrenByParent.get(cat.parentId) ?? [];
      list.push(cat);
      childrenByParent.set(cat.parentId, list);
    } else {
      orphans.push(cat);
    }
  }

  const options: CategoryOption[] = [];
  for (const main of mains) {
    options.push({ id: main.id, label: main.name });
    for (const child of childrenByParent.get(main.id) ?? []) {
      options.push({ id: child.id, label: `${main.name} › ${child.name}` });
    }
  }
  for (const orphan of orphans) {
    options.push({ id: orphan.id, label: orphan.name });
  }
  return options;
}

export function buildEditCategoryOptions(
  categories: Category[],
  currentCategoryId: number,
  fallbackName: string,
): CategoryOption[] {
  const activeOptions = buildActiveCategoryOptions(categories);
  if (activeOptions.some((option) => option.id === currentCategoryId)) {
    return activeOptions;
  }
  const byId = new Map(categories.map((cat) => [cat.id, cat]));
  const current = byId.get(currentCategoryId);
  const parent = current?.parentId != null ? byId.get(current.parentId) : undefined;
  const baseName = current
    ? parent
      ? `${parent.name} › ${current.name}`
      : current.name
    : fallbackName;
  return [{ id: currentCategoryId, label: `${baseName} (archived)` }, ...activeOptions];
}

export function CreateProductPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const createMutation = useCreateProduct({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListStaffProductsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() }),
        ]);
        await navigate({ to: "/products" });
      },
    },
  });

  return (
    <ProductFormLayout
      mode="create"
      isPending={createMutation.isPending}
      onSubmit={(payload, onError) => {
        createMutation.mutate(
          {
            data: {
              name: payload.name,
              categoryId: payload.categoryId,
              price: payload.price,
              warrantyDays: payload.warrantyDays,
              flatDeliveryFee: payload.flatDeliveryFee,
              description: payload.description,
            },
          },
          { onError },
        );
      }}
    />
  );
}

export function EditProductPage({ productId }: { productId: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const productQuery = useGetStaffProduct(productId, {
    query: { enabled: Number.isInteger(productId) && productId > 0 },
  });
  const categoriesQuery = useListStaffCategories({
    query: { enabled: Number.isInteger(productId) && productId > 0 },
  });

  const updateMutation = useUpdateProduct({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListStaffProductsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetStaffProductQueryKey(productId) }),
          queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() }),
        ]);
        await navigate({ to: "/products" });
      },
    },
  });

  if (!Number.isInteger(productId) || productId <= 0) {
    return (
      <ProductLoadCallout
        title="We can't find that product."
        description="Go back to Products and pick the product you want to edit."
      />
    );
  }

  if (productQuery.isPending || categoriesQuery.isPending) {
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        <BackToProducts />
        <Card>
          <CardContent className="py-8 type-body-sm text-ink-muted">Loading product…</CardContent>
        </Card>
      </div>
    );
  }

  if (productQuery.isError || categoriesQuery.isError) {
    const notice = problemNotice(productQuery.isError ? productQuery.error : categoriesQuery.error);
    return (
      <div className="flex max-w-3xl flex-col gap-6">
        <BackToProducts />
        <Callout tone={noticeTone(notice.kind)}>
          <NoticeIcon kind={notice.kind} strokeWidth={2} />
          <CalloutTitle>{notice.title}</CalloutTitle>
          <CalloutDescription>{notice.description}</CalloutDescription>
          <CalloutActions>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                if (productQuery.isError) void productQuery.refetch();
                if (categoriesQuery.isError) void categoriesQuery.refetch();
              }}
            >
              Try again
            </Button>
          </CalloutActions>
        </Callout>
      </div>
    );
  }

  return (
    <ProductFormLayout
      mode="edit"
      product={productQuery.data}
      initialCategories={categoriesQuery.data}
      isPending={updateMutation.isPending}
      onSubmit={(payload, onError) => {
        updateMutation.mutate(
          {
            id: productId,
            data: {
              name: payload.name,
              categoryId: payload.categoryId,
              price: payload.price,
              warrantyDays: payload.warrantyDays,
              flatDeliveryFee: payload.flatDeliveryFee ?? "",
              description: payload.description ?? "",
            },
          },
          { onError },
        );
      }}
    />
  );
}

interface ProductSubmitPayload {
  name: string;
  categoryId: number;
  price: string;
  warrantyDays: number;
  flatDeliveryFee: string | null;
  description: string | null;
}

function ProductFormLayout({
  mode,
  product,
  initialCategories,
  isPending,
  onSubmit,
}: {
  mode: "create" | "edit";
  product?: ProductDetail;
  initialCategories?: Category[];
  isPending: boolean;
  onSubmit: (payload: ProductSubmitPayload, onError: (error: unknown) => void) => void;
}) {
  const isEditing = mode === "edit" && product != null;
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const categoriesQuery = useListStaffCategories({
    query: { enabled: initialCategories == null },
  });
  const allCategories = initialCategories ?? categoriesQuery.data ?? [];
  const categoriesLoaded = initialCategories != null || categoriesQuery.isSuccess;
  const categoriesLoading = initialCategories == null && categoriesQuery.isPending;
  const categoryOptions = useMemo(
    () =>
      isEditing
        ? buildEditCategoryOptions(allCategories, product.categoryId, product.categoryName)
        : buildActiveCategoryOptions(allCategories),
    [allCategories, isEditing, product],
  );

  const singleDefaultVariant = product != null && product.variants.length === 1;
  const defaultPrice = product?.variants[0]?.price ?? "";

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: product?.name ?? "",
      categoryId: product != null ? String(product.categoryId) : "",
      price: defaultPrice,
      warrantyDays: product != null ? String(product.warrantyDays) : "7",
      flatDeliveryFee: product?.flatDeliveryFee ?? "",
      description: product?.description ?? "",
    },
  });

  useEffect(() => {
    if (product != null) {
      form.reset({
        name: product.name,
        categoryId: String(product.categoryId),
        price: product.variants[0]?.price ?? "0.00",
        warrantyDays: String(product.warrantyDays),
        flatDeliveryFee: product.flatDeliveryFee ?? "",
        description: product.description ?? "",
      });
    }
  }, [product, form]);

  const watchedName = form.watch("name");
  const displayedSlug = isEditing ? product.slug : slugPreview(watchedName.trim(), 158, "product");
  const { errors } = form.formState;
  const noActiveCategories = categoriesLoaded && categoryOptions.length === 0;

  const handleSaveError = (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    const trimmedDescription = values.description.trim();
    const trimmedFee = values.flatDeliveryFee.trim();
    onSubmit(
      {
        name: values.name.trim(),
        categoryId: Number(values.categoryId),
        price: values.price.trim(),
        warrantyDays: Number(values.warrantyDays.trim()),
        flatDeliveryFee: trimmedFee === "" ? null : trimmedFee,
        description: trimmedDescription === "" ? null : trimmedDescription,
      },
      handleSaveError,
    );
  });

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <BackToProducts />
        <div className="flex flex-col gap-1">
          <h1 className="type-headline text-balance text-ink">
            {isEditing ? `Edit ${product.name}` : "New product"}
          </h1>
          {!isEditing && (
            <p className="type-body-sm text-pretty text-ink-muted">
              Products without options start with one default variant at 0 stock.
            </p>
          )}
        </div>
      </header>

      {noActiveCategories && (
        <Callout tone="warning">
          <FolderIcon strokeWidth={2} aria-hidden="true" />
          <CalloutTitle>Add a category first</CalloutTitle>
          <CalloutDescription>
            Every product belongs to an active category before it can be saved.
          </CalloutDescription>
          <CalloutActions>
            <Link
              to="/products/categories"
              search={{ tab: "active" }}
              className={buttonVariants({ variant: "secondary", size: "sm" })}
            >
              Open categories
            </Link>
          </CalloutActions>
        </Callout>
      )}

      <form noValidate onSubmit={submitForm} className="flex flex-col gap-6">
        <ErrorSummary {...summary}>
          {summary.notice?.kind === "offline" && (
            <Button type="button" variant="secondary" size="sm" onClick={() => void submitForm()}>
              Try again
            </Button>
          )}
        </ErrorSummary>

        <Card>
          <CardHeader>
            <CardTitle>Details</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field data-invalid={!!errors.name}>
                <FieldLabel htmlFor="product-name">Name</FieldLabel>
                <Input
                  id="product-name"
                  placeholder="Smallwolf Mouse"
                  autoComplete="off"
                  aria-invalid={!!errors.name}
                  {...form.register("name")}
                />
                <FieldDescription>Brand first, as customers search for it.</FieldDescription>
                <FieldError errors={[errors.name]} />
              </Field>

              <Field>
                <FieldLabel htmlFor="product-slug-preview">Web address</FieldLabel>
                <output
                  id="product-slug-preview"
                  className="flex min-h-control-md items-center rounded-md bg-surface-sunken px-3 type-body-sm"
                >
                  <span className="text-ink-muted">/p/</span>
                  <span className="font-semibold text-ink">{displayedSlug}</span>
                </output>
                <FieldDescription>
                  {isEditing
                    ? "Renaming a product keeps its web address, so existing links don’t break."
                    : "Made from the name. If another product already uses it, a number is added."}
                </FieldDescription>
              </Field>

              <Field data-invalid={!!errors.categoryId} data-disabled={noActiveCategories}>
                <FieldLabel htmlFor="product-category">Category</FieldLabel>
                <Select
                  id="product-category"
                  disabled={categoriesLoading || noActiveCategories}
                  aria-invalid={!!errors.categoryId}
                  {...form.register("categoryId")}
                >
                  <option value="">
                    {categoriesLoading ? "Loading categories…" : "Pick a category"}
                  </option>
                  {categoryOptions.map((option) => (
                    <option key={option.id} value={String(option.id)}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <FieldDescription>Only active categories are shown.</FieldDescription>
                <FieldError errors={[errors.categoryId]} />
              </Field>

              <Field data-invalid={!!errors.description}>
                <FieldLabel htmlFor="product-description">Description (Optional)</FieldLabel>
                <Textarea
                  id="product-description"
                  placeholder="Key specs, box contents and compatibility notes."
                  aria-invalid={!!errors.description}
                  {...form.register("description")}
                />
                <FieldError errors={[errors.description]} />
              </Field>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <Field data-invalid={!!errors.warrantyDays}>
                  <FieldLabel htmlFor="product-warranty-days">Warranty (days)</FieldLabel>
                  <Input
                    id="product-warranty-days"
                    inputMode="numeric"
                    placeholder="7"
                    autoComplete="off"
                    aria-invalid={!!errors.warrantyDays}
                    {...form.register("warrantyDays")}
                  />
                  <FieldDescription>Use 0 for accessories without a warranty.</FieldDescription>
                  <FieldError errors={[errors.warrantyDays]} />
                </Field>

                <Field data-invalid={!!errors.flatDeliveryFee}>
                  <FieldLabel htmlFor="product-flat-delivery-fee">
                    Flat delivery fee, USD (Optional)
                  </FieldLabel>
                  <Input
                    id="product-flat-delivery-fee"
                    inputMode="decimal"
                    placeholder="2.00"
                    autoComplete="off"
                    aria-invalid={!!errors.flatDeliveryFee}
                    {...form.register("flatDeliveryFee")}
                  />
                  <FieldDescription>
                    Leave blank to use the delivery method fee instead.
                  </FieldDescription>
                  <FieldError errors={[errors.flatDeliveryFee]} />
                </Field>
              </div>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Price</CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <Field
                data-invalid={!!errors.price}
                data-disabled={isEditing && !singleDefaultVariant}
              >
                <FieldLabel htmlFor="product-price">Price (USD)</FieldLabel>
                <Input
                  id="product-price"
                  inputMode="decimal"
                  placeholder="25.00"
                  autoComplete="off"
                  disabled={isEditing && !singleDefaultVariant}
                  aria-invalid={!!errors.price}
                  {...form.register("price")}
                />
                <FieldDescription>
                  {isEditing && !singleDefaultVariant
                    ? "Prices are managed per variant."
                    : "Sale price for the default variant."}
                </FieldDescription>
                <FieldError errors={[errors.price]} />
              </Field>
            </FieldGroup>
          </CardContent>
        </Card>

        <div className="flex flex-wrap justify-end gap-3">
          <Link to="/products" className={buttonVariants({ variant: "secondary" })}>
            Cancel
          </Link>
          <Button type="submit" disabled={isPending || noActiveCategories}>
            {isPending ? "Saving…" : isEditing ? "Save changes" : "Save product"}
          </Button>
        </div>
      </form>
    </div>
  );
}

function BackToProducts() {
  return (
    <Link
      to="/products"
      className="inline-flex w-fit items-center gap-1 type-label text-ink-muted no-underline transition-control hover:text-ink"
    >
      <ArrowLeftIcon className="size-4" strokeWidth={2} aria-hidden="true" />
      Back to products
    </Link>
  );
}

function ProductLoadCallout({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <BackToProducts />
      <Callout tone="danger">
        <NoticeIcon kind="problem" strokeWidth={2} />
        <CalloutTitle>{title}</CalloutTitle>
        <CalloutDescription>{description}</CalloutDescription>
        <CalloutActions>
          <Link to="/products" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Go to products
          </Link>
        </CalloutActions>
      </Callout>
    </div>
  );
}
