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
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import { Textarea } from "@solid-tech/ui/components/textarea";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker, useNavigate } from "@tanstack/react-router";
import { ArchiveIcon, ArrowLeftIcon, FolderIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import {
  hasPhotoChanges,
  type PhotoChanges,
  type SavedVariantForPhotos,
} from "@/features/catalog/save-photos";
import { savePhotosInBackground } from "@/features/catalog/save-photos-in-background";
import { slugPreview } from "@/features/catalog/slug-preview";
import { useProductPhotos } from "@/features/catalog/use-product-photos";
import type { VariantPhotoSnapshot } from "@/features/catalog/variant-photo-links";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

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

  return (productId: number, changes: PhotoChanges, variants: SavedVariantForPhotos[]) =>
    void savePhotosInBackground({
      productId,
      changes,
      variants,
      queryClient,
      openProduct: () =>
        void navigate({ to: "/products/$id/edit", params: { id: String(productId) } }),
    });
}

/**
 * Goes back to Products once a save succeeded, without asking "Leave without saving?" (nothing is
 * lost). Only while the page that saved is still open: if the admin left during the save, they may
 * be typing on another form by now.
 */
function useBackToProductsAfterSave() {
  const navigate = useNavigate();
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);
  return async () => {
    if (isOpen.current) await navigate({ to: "/products", ignoreBlocker: true });
  };
}

export function CreateProductPage() {
  const queryClient = useQueryClient();
  const backToProducts = useBackToProductsAfterSave();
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
        // Awaited, so Save stays off ("Saving…") until Products has opened.
        await backToProducts();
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
          .then(
            (created) =>
              savePhotos(created.id, photoChanges, [
                ...created.variants,
                ...created.archivedVariants,
              ]),
            onError,
          );
      }}
    />
  );
}

export function EditProductPage({
  productId,
  whereWeBuy,
}: {
  productId: number;
  /** "Where we buy it", which saves on its own: the page puts it in the side column. */
  whereWeBuy?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const backToProducts = useBackToProductsAfterSave();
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
        // Awaited, so Save stays off ("Saving…") until Products has opened.
        await backToProducts();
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

  if (productQuery.isPending || categoriesQuery.isPending) return <ProductFormSkeleton />;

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
      whereWeBuy={whereWeBuy}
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
          .then(
            (updated) =>
              savePhotos(productId, photoChanges, [
                ...updated.variants,
                ...updated.archivedVariants,
              ]),
            onError,
          );
      }}
    />
  );
}

type ProductPhotos = Pick<ProductDetail, "photos" | "thumbnailPhotoId"> & {
  variants: VariantPhotoSnapshot[];
};
type ProductDetailsVariant = Omit<ProductDetail["variants"][number], "photoIds">;
type ProductDetails = Omit<
  ProductDetail,
  "photos" | "thumbnailPhotoId" | "variants" | "archivedVariants"
> & {
  variants: ProductDetailsVariant[];
  archivedVariants: ProductDetailsVariant[];
};

const selectProductPhotos = ({
  photos,
  thumbnailPhotoId,
  variants,
  archivedVariants,
}: ProductDetail): ProductPhotos => ({
  photos,
  thumbnailPhotoId,
  variants: [...variants, ...archivedVariants].map(({ id, isActive, optionValues, photoIds }) => ({
    id,
    isActive,
    optionValues,
    photoIds,
  })),
});

function selectProductDetails(product: ProductDetail): ProductDetails {
  const {
    photos: _photos,
    thumbnailPhotoId: _thumbnailPhotoId,
    variants,
    archivedVariants,
    ...details
  } = product;
  return {
    ...details,
    variants: variants.map(({ photoIds: _photoIds, ...variant }) => variant),
    archivedVariants: archivedVariants.map(({ photoIds: _photoIds, ...variant }) => variant),
  };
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
  whereWeBuy,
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
  whereWeBuy?: ReactNode;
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
  const nextOptionId = useRef(1);
  const [options, setOptions] = useState<OptionDraft[]>(() => hydrateOptions(product));
  const [variantRows, setVariantRows] = useState<VariantRowDraft[]>(() => hydrateVariants(product));
  const photos = useProductPhotos(
    savedPhotos?.photos ?? [],
    savedPhotos?.thumbnailPhotoId,
    options,
    savedPhotos?.variants ?? [],
  );
  // A photo still being cropped isn't in the changes yet, so saving waits for it.
  const isPreparingPhotos = photos.preparingCount > 0;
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

  // Save is enabled only when something changed, and leaving with changes asks first.
  const savedDraft = useMemo(
    () => draftKey(hydrateOptions(product), hydrateVariants(product)),
    [product],
  );
  const savedOptionsKey = useMemo(() => optionsKey(hydrateOptions(product)), [product]);
  const hasChanges =
    form.formState.isDirty ||
    draftKey(options, variantRows) !== savedDraft ||
    Object.values(valueDrafts).some((draft) => draft.trim() !== "") ||
    hasPhotoChanges(photos.changes) ||
    isPreparingPhotos;
  // While a save runs this still asks, as the save can fail. A link within the page (the skip
  // link) doesn't leave it, so it doesn't ask.
  const leave = useBlocker({
    shouldBlockFn: ({ current, next }) => hasChanges && current.pathname !== next.pathname,
    enableBeforeUnload: () => hasChanges,
    withResolver: true,
  });

  const isWide = useMediaQuery("(min-width: 80rem)");
  const [headerSentinel, isHeaderStuck] = useIsStuck();
  const formRef = useRef<HTMLFormElement>(null);
  // A notice isn't about a field and keeps the focus on Save, so bring it into view instead.
  useEffect(() => {
    if (!summary.notice) return;
    formRef.current
      ?.querySelector('[data-slot="error-summary"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [summary.notice]);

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
    const optionsChanged = optionsKey(options) !== savedOptionsKey;
    const hasSavedVariantPhotos = (savedPhotos?.variants ?? []).some(
      (variant) => variant.photoIds.length > 0,
    );
    const hasLinkedPhotos =
      photos.currentVariantLinks !== undefined &&
      (hasSavedVariantPhotos ||
        Object.values(photos.currentVariantLinks.targetsByKey).some(
          (target) => target === "all" || (Array.isArray(target) && target.length > 0),
        ));
    const submittedPhotoChanges: PhotoChanges =
      !photos.changes.variantLinks && optionsChanged && hasLinkedPhotos
        ? { ...photos.changes, variantLinks: photos.currentVariantLinks }
        : photos.changes;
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
      submittedPhotoChanges,
      handleSaveError,
    );
  });

  // Warranty and delivery fee share label, input and hint rows, and an error row once one has
  // an error; an empty row would still leave its gap.
  const feeFieldRows =
    errors.warrantyDays || errors.flatDeliveryFee ? "md:row-span-4" : "md:row-span-3";

  const detailsCard = (
    <Card>
      <CardHeader>
        <CardTitle>Details</CardTitle>
      </CardHeader>
      <CardContent>
        {/* From xl: the short fields on the left, the web address and description on the right. */}
        <div className="grid gap-4 xl:grid-cols-2">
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

            {/* Side by side, each field's label, input, hint and error share a row with the
                other's, so a label that wraps to two lines doesn't push its input down. */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <Field
                data-invalid={!!errors.warrantyDays}
                className={cn("md:grid md:grid-rows-subgrid", feeFieldRows)}
              >
                <FieldLabel htmlFor="product-warranty-days" className="md:self-end">
                  Warranty (days)
                </FieldLabel>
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

              <Field
                data-invalid={!!errors.flatDeliveryFee}
                className={cn("md:grid md:grid-rows-subgrid", feeFieldRows)}
              >
                <FieldLabel htmlFor="product-flat-delivery-fee" className="md:self-end">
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
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="product-slug-preview">Web address</FieldLabel>
              <output
                id="product-slug-preview"
                className="flex min-h-control-md items-center rounded-md bg-surface-sunken px-3 py-2 type-body-sm"
              >
                <span className="min-w-0 wrap-anywhere">
                  <span className="text-ink-muted">/p/</span>
                  <span className="font-semibold text-ink">{displayedSlug}</span>
                </span>
              </output>
              <FieldDescription>
                {isEditing
                  ? "Renaming a product keeps its web address, so existing links don’t break."
                  : "Made from the name. If another product already uses it, a number is added."}
              </FieldDescription>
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
          </FieldGroup>
        </div>
      </CardContent>
    </Card>
  );

  const photosCard = <ProductPhotosCard photos={photos} />;

  const optionsCards = enableOptionsEditor && (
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
  );

  // Archiving reloads the product, which would replace unsaved changes, so it waits for Save.
  const archiveAction = isEditing && product.isActive && onArchiveProduct && (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="secondary"
        disabled={isArchivingProduct || isPending || hasChanges}
        focusableWhenDisabled
        onClick={() => setArchiveDialogOpen(true)}
      >
        Archive product
      </Button>
      {hasChanges && <p className="type-body-sm text-ink-muted">Save your changes first.</p>}
    </div>
  );

  const isSaveDisabled = !hasChanges || isPending || noActiveCategories || isPreparingPhotos;
  // Shown beside the pinned Save on phones (DESIGN.md "Main column and side panel").
  const saveOffReason = isPending
    ? undefined
    : noActiveCategories
      ? "Add a category first"
      : isPreparingPhotos
        ? "Preparing photos…"
        : !hasChanges
          ? "No changes yet"
          : undefined;

  return (
    // The form holds the whole page, "Where we buy it" too: it ignores submits from forms inside
    // it, such as a link dialog's, which React passes up through the dialog's portal.
    <form
      ref={formRef}
      id="product-form"
      noValidate
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        if (event.target !== event.currentTarget) return;
        // Save stays focusable while it can't be used, so Enter in a field still lands here.
        if (isSaveDisabled) return event.preventDefault();
        void submitForm(event);
      }}
      className="flex flex-col gap-4"
    >
      <div className="relative">
        <BackToProducts />
        {/* Where the header starts to stick: from then on it has a line under it. */}
        <div
          ref={headerSentinel}
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-4 h-px"
        />
      </div>

      {/* From lg the header sticks, with Cancel and Save. Below lg, Save is pinned to the bottom of
          the screen instead and the tab bar hides; the back link above is the way to cancel. */}
      <header
        data-slot="form-header"
        className={cn(
          "-mx-4 flex items-center justify-between gap-4 border-b border-transparent bg-surface-sunken px-4 md:-mx-8 md:px-8 lg:sticky lg:top-0 lg:z-10 lg:min-h-topbar lg:py-2",
          isHeaderStuck && "lg:border-line",
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h1 className="type-page-title text-balance wrap-anywhere text-ink">
            {isEditing ? `Edit ${product.name}` : "New product"}
          </h1>
          {isEditing && !product.isActive && <Badge tone="neutral">Archived</Badge>}
        </div>
        <div
          data-slot="pinned-actions"
          className="fixed inset-x-0 bottom-0 z-30 bg-surface-raised pb-safe shadow-sheet lg:static lg:z-auto lg:shrink-0 lg:bg-transparent lg:pb-0 lg:shadow-none"
        >
          <div className="flex items-center gap-3 px-4 py-3 lg:gap-2 lg:p-0">
            {saveOffReason && (
              <p className="min-w-0 flex-1 type-body-sm text-ink-muted lg:hidden">
                {saveOffReason}
              </p>
            )}
            <Link
              to="/products"
              className={cn(buttonVariants({ variant: "secondary" }), "hidden lg:inline-flex")}
            >
              Cancel
            </Link>
            <Button
              type="submit"
              disabled={isSaveDisabled}
              focusableWhenDisabled
              className={cn(
                "max-lg:active:not-disabled:not-aria-disabled:scale-98 lg:w-auto",
                saveOffReason === undefined && "w-full",
              )}
            >
              {isPending ? "Saving…" : isEditing ? "Save changes" : "Save product"}
            </Button>
          </div>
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
            <CalloutActions className="flex-wrap items-center">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isUnarchivingProduct || hasChanges}
                focusableWhenDisabled
                onClick={onUnarchiveProduct}
              >
                {isUnarchivingProduct ? "Unarchiving…" : "Unarchive product"}
              </Button>
              {hasChanges && (
                <p className="type-body-sm text-ink-muted">Save your changes first.</p>
              )}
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

      {/* From xl: Details and Options in the main column, Photos and Where we buy it beside them.
          Below xl one column in the order the handoff gives. Chosen in React rather than CSS, so
          the order a keyboard goes through is the order on the screen. */}
      {isWide ? (
        <div className="grid grid-cols-[minmax(0,1fr)_var(--spacing-side-panel)] items-start gap-4">
          <div className="flex min-w-0 flex-col gap-4">
            {detailsCard}
            {optionsCards}
            {archiveAction}
          </div>
          <div className="flex min-w-0 flex-col gap-4">
            {photosCard}
            {whereWeBuy}
          </div>
        </div>
      ) : (
        <>
          {detailsCard}
          {photosCard}
          {optionsCards}
          {whereWeBuy}
          {archiveAction}
        </>
      )}

      <Dialog
        open={leave.status === "blocked"}
        onOpenChange={(open) => {
          if (!open) leave.reset?.();
        }}
      >
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Leave without saving?</DialogTitle>
            <DialogDescription>The changes you made on this page will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => leave.reset?.()}>
              Stay
            </Button>
            <Button type="button" variant="danger" onClick={() => leave.proceed?.()}>
              Leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
    </form>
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

/** What the options say, to tell whether option names or values changed (ignoring prices/archive). */
function optionsKey(options: OptionDraft[]): string {
  return JSON.stringify(
    options.map((opt) => [opt.name.trim(), opt.values.map((val) => val.trim())]),
  );
}

/** What the options and variants say, to tell whether the admin changed them. */
function draftKey(options: OptionDraft[], variants: VariantRowDraft[]): string {
  return JSON.stringify([
    options.map((opt) => [opt.name, opt.values, opt.existingStockValue ?? null]),
    variants.map((row) => [row.key, row.price, Boolean(row.isArchived)]),
  ]);
}

/** Whether the element after the returned ref has scrolled up to the top and sticks there. */
function useIsStuck() {
  const sentinel = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);
  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setIsStuck(!entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [sentinel, isStuck] as const;
}

/** The edit page's first load (DESIGN.md "Skeleton"): the header, then two cards. */
function ProductFormSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <BackToProducts />
      <div className="appear-late flex flex-col gap-4">
        <p role="status" className="sr-only">
          Loading product…
        </p>
        <div aria-hidden="true" className="flex flex-col gap-4">
          <div className="flex items-center lg:min-h-topbar lg:py-2">
            <Skeleton className="h-8 w-2/5" />
          </div>
          <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_var(--spacing-side-panel)]">
            <Skeleton className="h-96 rounded-lg" />
            <Skeleton className="h-80 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}
