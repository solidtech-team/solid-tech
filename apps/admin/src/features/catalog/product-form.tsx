import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getGetStaffProductQueryKey,
  getListStaffCategoriesQueryKey,
  getListStaffProductsQueryKey,
  getListStockQueryKey,
  getSearchAdminVariantsQueryKey,
  getSearchStaffVariantsQueryKey,
  problemNotice,
  useArchiveProduct,
  useCreateProduct,
  useGetStaffProduct,
  useListStaffCategories,
  useUnarchiveProduct,
  useUpdateProduct,
  type Category,
  type FormFieldError,
  type ProblemNotice,
  type ProductDetail,
  type ProductOptionInput,
  type ProductVariantInput,
} from "@solid-tech/api-client";
import { CreateProductRequest, MoneyRegExp } from "@solid-tech/api-client/zod";
import { Badge } from "@solid-tech/ui/components/badge";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, ArrowLeftIcon, FolderIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import {
  buildVariantRows,
  combinationKey,
  MAX_OPTION_VALUES,
  MAX_PRODUCT_OPTIONS,
  normalizeKey,
  ProductOptionsEditor,
  validateOptionsAndVariants,
  type OptionDraft,
  type VariantRowDraft,
} from "@/features/catalog/product-options-editor";
import { ProductPhotosCard } from "@/features/catalog/product-photos-card";
import type { PhotoChanges } from "@/features/catalog/save-photos";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import { slugPreview } from "@/features/catalog/slug-preview";
import { useProductPhotos } from "@/features/catalog/use-product-photos";

const moneyError = "Enter a USD amount like 12.50.";

const productFormSchema = CreateProductRequest.pick({ name: true, description: true }).extend({
  name: z
    .string()
    .trim()
    .min(1, "Enter a product name.")
    .max(150, "Enter a product name of up to 150 characters."),
  categoryId: z.string().min(1, "Pick a category."),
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
  warrantyDays: "product-warranty-days",
  flatDeliveryFee: "product-flat-delivery-fee",
  description: "product-description",
};

function resolveFieldInputId(fieldName: string): string | undefined {
  if (inputIds[fieldName]) return inputIds[fieldName];
  const variantMatch = /^variants\.(\d+)\.price$/.exec(fieldName);
  if (variantMatch) return `product-variant-price-${variantMatch[1]}`;
  const optionNameMatch = /^options\.(\d+)\.name$/.exec(fieldName);
  if (optionNameMatch) return `product-option-name-${optionNameMatch[1]}`;
  const optionValMatch = /^options\.(\d+)\.values/.exec(fieldName);
  if (optionValMatch) return `product-option-value-${optionValMatch[1]}`;
  const optionStockMatch = /^options\.(\d+)\.existingStockValue$/.exec(fieldName);
  if (optionStockMatch) return `product-option-stock-value-${optionStockMatch[1]}`;
  return undefined;
}

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: resolveFieldInputId(name), message }));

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

/** Saves photo changes once the product itself is saved, while the admin goes back to Products. */
function useSavePhotos() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return (productId: number, changes: PhotoChanges) =>
    void savePhotosInBackground({
      productId,
      changes,
      queryClient,
      openProduct: () =>
        void navigate({ to: "/products/$id/edit", params: { id: String(productId) } }),
    });
}

export function CreateProductPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const savePhotos = useSavePhotos();

  const createMutation = useCreateProduct({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getListStaffProductsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getSearchStaffVariantsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getSearchAdminVariantsQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getListStockQueryKey() }),
        ]);
        await navigate({ to: "/products" });
      },
    },
  });

  return (
    <ProductFormLayout
      mode="create"
      enableOptionsEditor
      isPending={createMutation.isPending}
      onSubmit={(payload, photoChanges, onError) => {
        // Not `mutate`'s own callbacks: they are dropped once this page has closed.
        createMutation
          .mutateAsync({
            data: {
              name: payload.name,
              categoryId: payload.categoryId,
              warrantyDays: payload.warrantyDays,
              flatDeliveryFee: payload.flatDeliveryFee,
              description: payload.description,
              options: payload.options,
              variants: payload.variants,
            },
          })
          .then((created) => savePhotos(created.id, photoChanges), onError);
      }}
    />
  );
}

export function EditProductPage({ productId }: { productId: number }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const savePhotos = useSavePhotos();

  // Two views of one request. Photos still uploading reload the product when they finish, and the
  // form starts over when its product changes: apart, that leaves what the admin has typed alone.
  const productQuery = useGetStaffProduct(productId, {
    query: {
      enabled: Number.isInteger(productId) && productId > 0,
      select: selectProductDetails,
    },
  });
  const photosQuery = useGetStaffProduct(productId, {
    query: { enabled: Number.isInteger(productId) && productId > 0, select: selectProductPhotos },
  });
  const categoriesQuery = useListStaffCategories({
    query: { enabled: Number.isInteger(productId) && productId > 0 },
  });

  const invalidateProductCaches = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: getListStaffProductsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getGetStaffProductQueryKey(productId) }),
      queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getSearchStaffVariantsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getSearchAdminVariantsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListStockQueryKey() }),
    ]);

  const updateMutation = useUpdateProduct({
    mutation: {
      onSuccess: async () => {
        await invalidateProductCaches();
        await navigate({ to: "/products" });
      },
    },
  });

  const archiveMutation = useArchiveProduct({
    mutation: {
      onSuccess: async (archived) => {
        await invalidateProductCaches();
        toast.success(`${archived.name} archived.`);
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const unarchiveMutation = useUnarchiveProduct({
    mutation: {
      onSuccess: async (unarchived) => {
        await invalidateProductCaches();
        toast.success(`${unarchived.name} is back on sale.`);
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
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
      <div className="flex w-full max-w-3xl flex-col gap-4">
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
      <div className="flex w-full max-w-3xl flex-col gap-4">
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
      // A form per product: "Open product" in a toast can go from one product straight to another.
      key={productId}
      mode="edit"
      enableOptionsEditor
      product={productQuery.data}
      savedPhotos={photosQuery.data}
      initialCategories={categoriesQuery.data}
      isPending={updateMutation.isPending}
      isArchivingProduct={archiveMutation.isPending}
      isUnarchivingProduct={unarchiveMutation.isPending}
      onArchiveProduct={() => archiveMutation.mutateAsync({ id: productId })}
      onUnarchiveProduct={() => unarchiveMutation.mutate({ id: productId })}
      onSubmit={(payload, photoChanges, onError) => {
        updateMutation
          .mutateAsync({
            id: productId,
            data: {
              name: payload.name,
              categoryId: payload.categoryId,
              warrantyDays: payload.warrantyDays,
              flatDeliveryFee: payload.flatDeliveryFee ?? "",
              description: payload.description ?? "",
              options: payload.options,
              variants: payload.variants,
            },
          })
          .then(() => savePhotos(productId, photoChanges), onError);
      }}
    />
  );
}

type ProductPhotos = Pick<ProductDetail, "photos" | "thumbnailPhotoId">;
type ProductDetails = Omit<ProductDetail, keyof ProductPhotos>;

const selectProductPhotos = ({ photos, thumbnailPhotoId }: ProductDetail): ProductPhotos => ({
  photos,
  thumbnailPhotoId,
});

function selectProductDetails(product: ProductDetail): ProductDetails {
  const { photos: _photos, thumbnailPhotoId: _thumbnailPhotoId, ...details } = product;
  return details;
}

interface ProductSubmitPayload {
  name: string;
  categoryId: number;
  warrantyDays: number;
  flatDeliveryFee: string | null;
  description: string | null;
  options: ProductOptionInput[];
  variants: ProductVariantInput[];
}

function attachRestoredOptionKeyIds(
  nextOptions: OptionDraft[],
  savedProductOptions: ProductDetail["options"],
): OptionDraft[] {
  if (savedProductOptions.length === 0) return nextOptions;
  const presentSavedIds = new Set(nextOptions.filter((opt) => opt.saved).map((opt) => opt.id));
  const removedSavedByName = new Map<string, string>();
  for (const savedOpt of savedProductOptions) {
    const savedKeyId = `opt-${savedOpt.id}`;
    if (!presentSavedIds.has(savedKeyId)) {
      removedSavedByName.set(normalizeKey(savedOpt.name), savedKeyId);
    }
  }
  const claimed = new Set<string>();
  return nextOptions.map((opt) => {
    if (opt.saved) return opt;
    const matchedSavedKeyId = removedSavedByName.get(normalizeKey(opt.name));
    if (matchedSavedKeyId && !claimed.has(matchedSavedKeyId)) {
      claimed.add(matchedSavedKeyId);
      return { ...opt, keyId: matchedSavedKeyId };
    }
    return opt.keyId != null ? { ...opt, keyId: undefined } : opt;
  });
}

function hydrateOptions(product?: ProductDetails): OptionDraft[] {
  if (!product || product.options.length === 0) return [];
  return product.options.map((opt) => ({
    id: `opt-${opt.id}`,
    name: opt.name,
    values: opt.values.map((v) => v.value),
    saved: true,
  }));
}

function hydrateVariants(product?: ProductDetails): VariantRowDraft[] {
  if (!product || product.options.length === 0) return [];
  const allowedValuesByOptionId = new Map<number, Set<string>>();
  for (const opt of product.options) {
    allowedValuesByOptionId.set(opt.id, new Set(opt.values.map((v) => normalizeKey(v.value))));
  }
  const toRow = (
    variant: ProductDetails["variants"][number],
    isArchived: boolean,
  ): VariantRowDraft => {
    const selections = variant.optionValues.map((sel) => ({
      optionId: `opt-${sel.optionId}`,
      optionName: sel.optionName,
      value: sel.value,
    }));
    return {
      key: combinationKey(selections),
      label: selections.map((sel) => sel.value).join(" / "),
      optionValues: selections,
      price: variant.price,
      stockOnHand: variant.stockOnHand,
      existingId: variant.id,
      ...(isArchived ? { isArchived: true } : {}),
    };
  };

  const rowsByKey = new Map<string, VariantRowDraft>();
  for (const variant of product.variants) {
    const row = toRow(variant, false);
    rowsByKey.set(row.key, row);
  }
  for (const variant of product.archivedVariants) {
    if (variant.optionValues.length !== product.options.length) continue;
    const matchesCurrentOptions = variant.optionValues.every((sel) =>
      allowedValuesByOptionId.get(sel.optionId)?.has(normalizeKey(sel.value)),
    );
    if (!matchesCurrentOptions) continue;
    const row = toRow(variant, true);
    if (!rowsByKey.has(row.key)) {
      rowsByKey.set(row.key, row);
    }
  }
  return buildVariantRows(hydrateOptions(product), [...rowsByKey.values()], {
    hydratedRows: [...rowsByKey.values()],
  });
}

function ProductFormLayout({
  mode,
  enableOptionsEditor,
  product,
  savedPhotos,
  initialCategories,
  isPending,
  isArchivingProduct = false,
  isUnarchivingProduct = false,
  onArchiveProduct,
  onUnarchiveProduct,
  onSubmit,
}: {
  mode: "create" | "edit";
  enableOptionsEditor: boolean;
  product?: ProductDetails;
  savedPhotos?: ProductPhotos;
  initialCategories?: Category[];
  isPending: boolean;
  isArchivingProduct?: boolean;
  isUnarchivingProduct?: boolean;
  onArchiveProduct?: () => Promise<unknown>;
  onUnarchiveProduct?: () => void;
  onSubmit: (
    payload: ProductSubmitPayload,
    photoChanges: PhotoChanges,
    onError: (error: unknown) => void,
  ) => void;
}) {
  const isEditing = mode === "edit" && product != null;
  const [archiveDialogOpen, setArchiveDialogOpen] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );
  const photos = useProductPhotos(savedPhotos?.photos ?? [], savedPhotos?.thumbnailPhotoId);
  // A photo still being cropped isn't in the changes yet, so saving waits for it.
  const isPreparingPhotos = photos.preparingCount > 0;
  const nextOptionId = useRef(1);
  const [options, setOptions] = useState<OptionDraft[]>(() => hydrateOptions(product));
  const [variantRows, setVariantRows] = useState<VariantRowDraft[]>(() => hydrateVariants(product));
  const lastVariantRowsRef = useRef<VariantRowDraft[]>(variantRows);
  const [optionsCardError, setOptionsCardError] = useState<string | undefined>(undefined);
  const [optionErrors, setOptionErrors] = useState<Record<number, string>>({});
  const [stockValueErrors, setStockValueErrors] = useState<Record<number, string>>({});
  const [variantErrors, setVariantErrors] = useState<Record<number, string>>({});
  const [valueDrafts, setValueDrafts] = useState<Record<string, string>>({});
  const [valueDraftErrors, setValueDraftErrors] = useState<Record<string, string>>({});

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

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: product?.name ?? "",
      categoryId: product != null ? String(product.categoryId) : "",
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
        warrantyDays: String(product.warrantyDays),
        flatDeliveryFee: product.flatDeliveryFee ?? "",
        description: product.description ?? "",
      });
      setOptions(hydrateOptions(product));
      const initialVariants = hydrateVariants(product);
      setVariantRows(initialVariants);
      lastVariantRowsRef.current = initialVariants;
      setOptionsCardError(undefined);
      setOptionErrors({});
      setStockValueErrors({});
      setVariantErrors({});
      setValueDrafts({});
      setValueDraftErrors({});
    }
  }, [product, form]);

  const watchedName = form.watch("name");
  const watchedCategoryId = form.watch("categoryId");
  const displayedSlug = isEditing ? product.slug : slugPreview(watchedName.trim(), 158, "product");
  const { errors } = form.formState;
  const noActiveCategories = categoriesLoaded && categoryOptions.length === 0;
  const selectedCategoryArchived = useMemo(() => {
    if (watchedCategoryId === "") return false;
    const selectedId = Number(watchedCategoryId);
    const matched = allCategories.find((cat) => cat.id === selectedId);
    if (matched != null) return !matched.isActive;
    return isEditing && product.categoryId === selectedId;
  }, [allCategories, isEditing, product, watchedCategoryId]);

  const hasExistingStock = useMemo(
    () => isEditing && product.variants.some((v) => v.stockOnHand > 0),
    [isEditing, product],
  );
  const isLegacyOptionless = isEditing && product.options.length === 0;
  const legacyDefaultVariant = useMemo(() => {
    if (!isLegacyOptionless || product.variants.length === 0) return undefined;
    const first = product.variants[0];
    return { id: first.id, price: first.price, stockOnHand: first.stockOnHand };
  }, [isLegacyOptionless, product]);

  const { lockedOptionIds, lockedValuesByOptionId } = useMemo(() => {
    const optionIds = new Set<string>();
    const valuesByOption = new Map<string, Set<string>>();
    if (!isEditing) {
      return { lockedOptionIds: optionIds, lockedValuesByOptionId: valuesByOption };
    }
    for (const variant of product.variants) {
      if (!variant.isActive || variant.stockOnHand <= 0) continue;
      for (const sel of variant.optionValues) {
        const key = `opt-${sel.optionId}`;
        optionIds.add(key);
        let vals = valuesByOption.get(key);
        if (!vals) {
          vals = new Set<string>();
          valuesByOption.set(key, vals);
        }
        vals.add(normalizeKey(sel.value));
      }
    }
    return { lockedOptionIds: optionIds, lockedValuesByOptionId: valuesByOption };
  }, [isEditing, product]);

  const hydratedProductVariants = useMemo(() => hydrateVariants(product), [product]);

  const syncVariants = (nextOptions: OptionDraft[], previousRows: VariantRowDraft[]) => {
    const resolvedOptions = attachRestoredOptionKeyIds(nextOptions, product?.options ?? []);
    const sourceRows = previousRows.length > 0 ? previousRows : lastVariantRowsRef.current;
    const nextRows = buildVariantRows(resolvedOptions, sourceRows, {
      hydratedRows: hydratedProductVariants,
      legacyDefaultVariant,
    });
    setVariantRows(nextRows);
    if (nextOptions.length === 0) {
      lastVariantRowsRef.current = [];
    } else if (nextRows.length > 0) {
      lastVariantRowsRef.current = nextRows;
    }
    setOptionsCardError(undefined);
    setOptionErrors({});
    setStockValueErrors({});
    setVariantErrors({});
  };

  const handleAddOption = () => {
    if (options.length >= MAX_PRODUCT_OPTIONS) return;
    const id = `new-opt-${nextOptionId.current++}`;
    const next = [...options, { id, name: "", values: [] }];
    setOptions(next);
    syncVariants(next, variantRows);
  };

  const handleRenameOption = (index: number, name: string) => {
    const next = options.map((opt, idx) => (idx === index ? { ...opt, name } : opt));
    setOptions(next);
    syncVariants(next, variantRows);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 1) return;
    const removed = options[index];
    if (removed?.saved && lockedOptionIds.has(removed.id)) return;
    const next = options.filter((_, idx) => idx !== index);
    setOptions(next);
    if (removed) {
      setValueDrafts((prev) => {
        const copy = { ...prev };
        delete copy[removed.id];
        return copy;
      });
      setValueDraftErrors((prev) => {
        const copy = { ...prev };
        delete copy[removed.id];
        return copy;
      });
    }
    syncVariants(next, variantRows);
  };

  const handleChangeValueDraft = (optionId: string, value: string) => {
    setValueDrafts((prev) => ({ ...prev, [optionId]: value }));
    setValueDraftErrors((prev) => {
      if (!(optionId in prev)) return prev;
      const copy = { ...prev };
      delete copy[optionId];
      return copy;
    });
  };

  const handleCommitValueDraft = (optionIndex: number, optionId: string) => {
    const raw = (valueDrafts[optionId] ?? "").trim();
    if (raw.length === 0) {
      setValueDraftErrors((prev) => ({ ...prev, [optionId]: "Enter a value to add." }));
      return;
    }
    const err = handleAddValue(optionIndex, raw);
    if (err != null) {
      setValueDraftErrors((prev) => ({ ...prev, [optionId]: err }));
      return;
    }
    setValueDrafts((prev) => ({ ...prev, [optionId]: "" }));
    setValueDraftErrors((prev) => {
      const copy = { ...prev };
      delete copy[optionId];
      return copy;
    });
  };

  const handleAddValue = (index: number, rawValue: string): string | null => {
    const trimmed = rawValue.trim();
    if (trimmed.length === 0) return "Enter a value to add.";
    if (trimmed.length > 50) return "Enter a value of up to 50 characters.";
    const target = options[index];
    if (!target) return null;
    if (target.values.length >= MAX_OPTION_VALUES) {
      return `An option can have up to ${MAX_OPTION_VALUES} values.`;
    }
    if (target.values.some((existing) => normalizeKey(existing) === normalizeKey(trimmed))) {
      return `"${trimmed}" is already added.`;
    }
    const next = options.map((opt, idx) =>
      idx === index ? { ...opt, values: [...opt.values, trimmed] } : opt,
    );
    setOptions(next);
    syncVariants(next, variantRows);
    return null;
  };

  const handleRemoveValue = (optionIndex: number, valueIndex: number) => {
    const target = options[optionIndex];
    const removedValue = target?.values[valueIndex];
    if (
      target?.saved &&
      removedValue &&
      lockedValuesByOptionId.get(target.id)?.has(normalizeKey(removedValue))
    ) {
      return;
    }
    const next = options.map((opt, idx) => {
      if (idx !== optionIndex) return opt;
      const nextValues = opt.values.filter((_, vIdx) => vIdx !== valueIndex);
      const clearedStockValue =
        opt.existingStockValue &&
        removedValue &&
        normalizeKey(opt.existingStockValue) === normalizeKey(removedValue)
          ? undefined
          : opt.existingStockValue;
      return { ...opt, values: nextValues, existingStockValue: clearedStockValue };
    });
    setOptions(next);
    syncVariants(next, variantRows);
  };

  const handleChangeExistingStockValue = (optionIndex: number, value: string) => {
    const next = options.map((opt, idx) =>
      idx === optionIndex ? { ...opt, existingStockValue: value || undefined } : opt,
    );
    setOptions(next);
    syncVariants(next, variantRows);
  };

  const extraArchivedVariants = useMemo(() => {
    if (!isEditing || product.archivedVariants.length === 0) return [];
    const currentRowKeys = new Set(variantRows.map((row) => row.key));
    return product.archivedVariants.filter((variant) => {
      if (variant.optionValues.length === 0) return true;
      const key = combinationKey(
        variant.optionValues.map((sel) => ({
          optionId: `opt-${sel.optionId}`,
          optionName: sel.optionName,
          value: sel.value,
        })),
      );
      return !currentRowKeys.has(key);
    });
  }, [isEditing, product, variantRows]);

  const handleToggleVariantArchived = (variantIndex: number) => {
    setVariantRows((prev) => {
      const next = prev.map((row, idx) =>
        idx === variantIndex ? { ...row, isArchived: !row.isArchived } : row,
      );
      lastVariantRowsRef.current = next;
      return next;
    });
  };

  const handleChangeVariantPrice = (variantIndex: number, price: string) => {
    setVariantRows((prev) => {
      const next = prev.map((row, idx) => (idx === variantIndex ? { ...row, price } : row));
      lastVariantRowsRef.current = next;
      return next;
    });
    setVariantErrors((prev) => {
      if (!(variantIndex in prev)) return prev;
      const next = { ...prev };
      delete next[variantIndex];
      return next;
    });
  };

  const handleSaveError = (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    if (fields.length > 0) {
      const nextOptErrors: Record<number, string> = {};
      const nextStockValErrors: Record<number, string> = {};
      const nextVarErrors: Record<number, string> = {};
      for (const field of fields) {
        const varMatch = /^variants\.(\d+)\.price$/.exec(field.name);
        if (varMatch) nextVarErrors[Number(varMatch[1])] = field.message;
        const stockMatch = /^options\.(\d+)\.existingStockValue$/.exec(field.name);
        if (stockMatch) {
          nextStockValErrors[Number(stockMatch[1])] = field.message;
          continue;
        }
        const optMatch = /^options\.(\d+)\./.exec(field.name);
        if (optMatch) nextOptErrors[Number(optMatch[1])] = field.message;
      }
      if (Object.keys(nextOptErrors).length > 0) setOptionErrors(nextOptErrors);
      if (Object.keys(nextStockValErrors).length > 0) setStockValueErrors(nextStockValErrors);
      if (Object.keys(nextVarErrors).length > 0) setVariantErrors(nextVarErrors);
      setSummary({ items: toSummary(fields) });
      return;
    }
    setSummary({ notice: problemNotice(error, "form") });
  };

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    setOptionsCardError(undefined);

    if (options.length === 0) {
      const msg = "Add at least one option.";
      setOptionsCardError(msg);
      setSummary({ items: [{ id: "product-options-card", message: msg }] });
      return;
    }

    const uncommittedErrors: Record<string, string> = {};
    const uncommittedSummary: ErrorSummaryItem[] = [];
    for (let i = 0; i < options.length; i++) {
      const pendingValue = (valueDrafts[options[i].id] ?? "").trim();
      if (pendingValue.length > 0) {
        const msg = `Press "Add value" to add "${pendingValue}", or clear the box.`;
        uncommittedErrors[options[i].id] = msg;
        uncommittedSummary.push({ id: `product-option-value-${i}`, message: msg });
      }
    }

    const validation = validateOptionsAndVariants(options, variantRows, {
      requireExistingStockValue: hasExistingStock,
    });
    const combinedSummary = [...uncommittedSummary, ...validation.summaryErrors];
    if (combinedSummary.length > 0) {
      setValueDraftErrors(uncommittedErrors);
      setOptionErrors(validation.optionErrors);
      setStockValueErrors(validation.stockValueErrors);
      setVariantErrors(validation.variantErrors);
      setSummary({ items: combinedSummary });
      return;
    }
    setValueDraftErrors({});
    setStockValueErrors({});

    const trimmedDescription = values.description.trim();
    const trimmedFee = values.flatDeliveryFee.trim();
    onSubmit(
      {
        name: values.name.trim(),
        categoryId: Number(values.categoryId),
        warrantyDays: Number(values.warrantyDays.trim()),
        flatDeliveryFee: trimmedFee === "" ? null : trimmedFee,
        description: trimmedDescription === "" ? null : trimmedDescription,
        options: options.map((opt) => {
          const trimmedValues = opt.values.map((val) => val.trim());
          const stockVal =
            isEditing && hasExistingStock && !opt.saved
              ? opt.existingStockValue?.trim() ||
                (trimmedValues.length === 1 ? trimmedValues[0] : undefined)
              : undefined;
          return {
            name: opt.name.trim(),
            values: trimmedValues,
            ...(stockVal ? { existingStockValue: stockVal } : {}),
          };
        }),
        variants: variantRows.map((row) => ({
          optionValues: row.optionValues.map((sel) => ({
            optionName: sel.optionName,
            value: sel.value,
          })),
          price: row.price.trim(),
          ...(isEditing ? { archived: Boolean(row.isArchived) } : {}),
        })),
      },
      photos.changes,
      handleSaveError,
    );
  });

  return (
    <div className="flex w-full max-w-3xl flex-col gap-4">
      <header className="flex flex-col gap-3">
        <BackToProducts />
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="type-page-title text-balance text-ink">
            {isEditing ? `Edit ${product.name}` : "New product"}
          </h1>
          {isEditing && !product.isActive && <Badge tone="neutral">Archived</Badge>}
        </div>
      </header>

      {isEditing && !product.isActive && (
        <Callout tone="quiet">
          <ArchiveIcon strokeWidth={2} aria-hidden="true" />
          <CalloutTitle>This product is archived</CalloutTitle>
          <CalloutDescription>
            It is hidden from the website, POS and employees, while past orders and stock history
            stay intact.
          </CalloutDescription>
          {onUnarchiveProduct && (
            <CalloutActions>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isUnarchivingProduct}
                onClick={onUnarchiveProduct}
              >
                {isUnarchivingProduct ? "Unarchiving…" : "Unarchive product"}
              </Button>
            </CalloutActions>
          )}
        </Callout>
      )}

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

      <form noValidate onSubmit={submitForm} className="flex flex-col gap-4">
        <ErrorSummary {...summary}>
          {summary.notice?.kind === "offline" && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={isPreparingPhotos}
              onClick={() => void submitForm()}
            >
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
                <FieldDescription>
                  {selectedCategoryArchived
                    ? "This category is archived. Pick an active one to move it."
                    : "Only active categories are shown."}
                </FieldDescription>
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

        <ProductPhotosCard photos={photos} />

        {enableOptionsEditor && (
          <ProductOptionsEditor
            options={options}
            variants={variantRows}
            optionsCardError={optionsCardError}
            optionErrors={optionErrors}
            stockValueErrors={stockValueErrors}
            variantErrors={variantErrors}
            valueDrafts={valueDrafts}
            valueDraftErrors={valueDraftErrors}
            lockedOptionIds={lockedOptionIds}
            lockedValuesByOptionId={lockedValuesByOptionId}
            isEditing={isEditing}
            isProductArchived={isEditing && !product.isActive}
            hasExistingStock={hasExistingStock}
            isLegacyOptionless={isLegacyOptionless}
            extraArchivedVariants={extraArchivedVariants}
            onAddOption={handleAddOption}
            onRenameOption={handleRenameOption}
            onRemoveOption={handleRemoveOption}
            onChangeValueDraft={handleChangeValueDraft}
            onCommitValueDraft={handleCommitValueDraft}
            onRemoveValue={handleRemoveValue}
            onChangeExistingStockValue={handleChangeExistingStockValue}
            onChangeVariantPrice={handleChangeVariantPrice}
            onToggleVariantArchived={isEditing ? handleToggleVariantArchived : undefined}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {isEditing && product.isActive && onArchiveProduct && (
              <Button
                type="button"
                variant="secondary"
                disabled={isArchivingProduct || isPending}
                onClick={() => setArchiveDialogOpen(true)}
              >
                Archive product
              </Button>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-3">
            <Link to="/products" className={buttonVariants({ variant: "secondary" })}>
              Cancel
            </Link>
            <Button type="submit" disabled={isPending || noActiveCategories || isPreparingPhotos}>
              {isPending ? "Saving…" : isEditing ? "Save changes" : "Save product"}
            </Button>
          </div>
        </div>
      </form>

      {isEditing && onArchiveProduct && (
        <Dialog
          open={archiveDialogOpen}
          onOpenChange={(next) => {
            if (!next && isArchivingProduct) return;
            setArchiveDialogOpen(next);
          }}
        >
          <DialogContent role="alertdialog" showCloseButton={!isArchivingProduct}>
            <DialogHeader>
              <DialogTitle>Archive {product.name}?</DialogTitle>
              <DialogDescription>
                It will disappear from the website, POS and employee views. Past orders and stock
                history stay intact, and you can unarchive it later.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                disabled={isArchivingProduct}
                onClick={() => setArchiveDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={isArchivingProduct}
                onClick={() => {
                  void onArchiveProduct().then(
                    () => setArchiveDialogOpen(false),
                    () => undefined,
                  );
                }}
              >
                {isArchivingProduct ? "Archiving…" : "Archive product"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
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
    <div className="flex w-full max-w-3xl flex-col gap-4">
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
