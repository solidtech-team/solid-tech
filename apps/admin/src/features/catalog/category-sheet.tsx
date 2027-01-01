import { zodResolver } from "@hookform/resolvers/zod";
import {
  applyFieldErrors,
  getListStaffCategoriesQueryKey,
  problemNotice,
  useArchiveCategory,
  useCreateCategory,
  useUpdateCategory,
  type Category,
  type FormFieldError,
  type ProblemNotice,
} from "@solid-tech/api-client";
import { CreateCategoryRequest } from "@solid-tech/api-client/zod";
import { Button } from "@solid-tech/ui/components/button";
import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";
import {
  Dialog,
  DialogClose,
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
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@solid-tech/ui/components/sheet";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import { EyeIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import * as z from "zod";
import { slugPreview } from "@/features/catalog/slug-preview";

const categoryFormSchema = CreateCategoryRequest.pick({ name: true }).extend({
  name: z.string().trim().min(1, "Enter a name.").max(100, "Enter a name of up to 100 characters."),
  parentId: z.string(),
});

type CategoryFormValues = z.infer<typeof categoryFormSchema>;

const inputIds: Record<string, string> = {
  name: "category-name",
  parentId: "category-parent",
};

const toSummary = (errors: FormFieldError[]): ErrorSummaryItem[] =>
  errors.map(({ name, message }) => ({ id: inputIds[name], message }));

// Key Screens artboard #60 ("Admin · Add a category (sub-category)") and Edit/Archive mode.
export function CategorySheet({
  open,
  onOpenChange,
  editingCategory,
  hasChildren,
  activeChildCount,
  branchActiveProducts,
  defaultParentId,
  mainCategories,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCategory: Category | null;
  hasChildren: boolean;
  activeChildCount: number;
  branchActiveProducts: number;
  defaultParentId: number | null;
  mainCategories: Category[];
}) {
  const queryClient = useQueryClient();
  const isEditing = editingCategory != null;
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [summary, setSummary] = useState<{ items?: ErrorSummaryItem[]; notice?: ProblemNotice }>(
    {},
  );

  const form = useForm<CategoryFormValues>({
    resolver: zodResolver(categoryFormSchema),
    defaultValues: {
      name: "",
      parentId: "",
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        name: editingCategory?.name ?? "",
        parentId:
          editingCategory != null
            ? editingCategory.parentId != null
              ? String(editingCategory.parentId)
              : ""
            : defaultParentId != null
              ? String(defaultParentId)
              : "",
      });
      setSummary({});
      setConfirmArchiveOpen(false);
    }
  }, [open, editingCategory, defaultParentId, form]);

  const handleSaveError = (error: unknown) => {
    const fields = applyFieldErrors(error, form.setError);
    setSummary(
      fields.length > 0 ? { items: toSummary(fields) } : { notice: problemNotice(error, "form") },
    );
  };

  const handleSaveSuccess = () => {
    void queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() });
    onOpenChange(false);
  };

  const createMutation = useCreateCategory({
    mutation: {
      onSuccess: handleSaveSuccess,
      onError: handleSaveError,
    },
  });

  const updateMutation = useUpdateCategory({
    mutation: {
      onSuccess: (updated) => {
        // The form fills from the list, so opening it again before the refresh must show this save.
        queryClient.setQueryData<Category[]>(getListStaffCategoriesQueryKey(), (categories) =>
          categories?.map((category) => (category.id === updated.id ? updated : category)),
        );
        handleSaveSuccess();
      },
      onError: handleSaveError,
    },
  });

  const archiveMutation = useArchiveCategory({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() });
        setConfirmArchiveOpen(false);
        onOpenChange(false);
      },
      onError: (error) => {
        setConfirmArchiveOpen(false);
        toastNotice(problemNotice(error));
      },
    },
  });

  const isPending =
    createMutation.isPending || updateMutation.isPending || archiveMutation.isPending;

  const handleSheetOpenChange = (nextOpen: boolean, eventDetails?: { cancel: () => void }) => {
    if (!nextOpen && isPending) {
      eventDetails?.cancel();
      return;
    }
    onOpenChange(nextOpen);
  };

  const handleArchiveDialogOpenChange = (
    nextOpen: boolean,
    eventDetails?: { cancel: () => void },
  ) => {
    if (!nextOpen && archiveMutation.isPending) {
      eventDetails?.cancel();
      return;
    }
    setConfirmArchiveOpen(nextOpen);
  };
  const parentOptions = mainCategories.filter((cat) => cat.id !== editingCategory?.id);
  const watchedName = form.watch("name");
  const watchedParentId = form.watch("parentId");
  const selectedParent = parentOptions.find((cat) => String(cat.id) === watchedParentId);
  const displayName = watchedName.trim() || "New category";
  const displayedSlug = isEditing
    ? editingCategory.slug
    : slugPreview(watchedName.trim() || "new-category");
  const canArchive = isEditing && editingCategory.isActive && branchActiveProducts === 0;
  const { errors } = form.formState;

  const submitForm = form.handleSubmit((values) => {
    setSummary({});
    const payload = {
      name: values.name.trim(),
      parentId: values.parentId ? Number(values.parentId) : null,
    };
    if (isEditing) {
      updateMutation.mutate({ id: editingCategory.id, data: payload });
    } else {
      createMutation.mutate({ data: payload });
    }
  });

  return (
    <>
      <Sheet open={open} onOpenChange={handleSheetOpenChange}>
        <SheetContent side="right">
          <SheetHeader>
            <SheetTitle>{isEditing ? "Edit category" : "Add a category"}</SheetTitle>
          </SheetHeader>

          <form
            id="category-form"
            noValidate
            onSubmit={submitForm}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <div className="flex flex-1 flex-col gap-6 overflow-y-auto overscroll-contain p-6">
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
                <Field data-invalid={!!errors.name}>
                  <FieldLabel htmlFor="category-name">Name</FieldLabel>
                  <Input
                    id="category-name"
                    placeholder="Light bars"
                    autoComplete="off"
                    aria-invalid={!!errors.name}
                    {...form.register("name")}
                  />
                  <FieldDescription>As customers see it in the website menu.</FieldDescription>
                  <FieldError errors={[errors.name]} />
                </Field>

                <Field data-invalid={!!errors.parentId} data-disabled={hasChildren}>
                  <FieldLabel htmlFor="category-parent">Show it inside</FieldLabel>
                  <Select
                    id="category-parent"
                    disabled={hasChildren}
                    aria-invalid={!!errors.parentId}
                    {...form.register("parentId")}
                  >
                    <option value="">Nothing: it’s a main category</option>
                    {parentOptions.map((category) => (
                      <option key={category.id} value={String(category.id)}>
                        {category.name}
                      </option>
                    ))}
                  </Select>
                  <FieldDescription>
                    {hasChildren
                      ? "This category has sub-categories, so it must stay a main category."
                      : "A sub-category sits inside one main category. Sub-categories can’t have their own."}
                  </FieldDescription>
                  <FieldError errors={[errors.parentId]} />
                </Field>

                <Field>
                  <FieldLabel htmlFor="category-slug-preview">Web address</FieldLabel>
                  <output
                    id="category-slug-preview"
                    className="flex min-h-control-md items-center rounded-md bg-surface-sunken px-3 type-body-sm"
                  >
                    <span className="text-ink-muted">/c/</span>
                    <span className="font-semibold text-ink">{displayedSlug}</span>
                  </output>
                  <FieldDescription>
                    {isEditing
                      ? "Renaming a category keeps its web address, so existing links don’t break."
                      : "Made from the name. If another category already uses it, a number is added (light-bars-2)."}
                  </FieldDescription>
                </Field>
              </FieldGroup>

              <Callout tone="quiet">
                <EyeIcon strokeWidth={2} aria-hidden="true" />
                <CalloutTitle>On the website</CalloutTitle>
                <CalloutDescription>
                  <p className="font-semibold text-ink">
                    {selectedParent ? `${selectedParent.name} › ${displayName}` : displayName}
                  </p>
                  <p>It shows once a product on sale is in it.</p>
                </CalloutDescription>
              </Callout>

              {isEditing && editingCategory.isActive && (
                <div className="flex flex-col items-start gap-2 border-t border-line pt-6">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!canArchive || isPending}
                    onClick={() => setConfirmArchiveOpen(true)}
                  >
                    Archive category
                  </Button>
                  <p className="type-caption text-pretty text-ink-muted">
                    {canArchive
                      ? "Hides it from the website. Past products and orders keep their history."
                      : `Move or archive the ${branchActiveProducts} ${branchActiveProducts === 1 ? "product" : "products"} on sale here before archiving.`}
                  </p>
                </div>
              )}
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
              <Button type="submit" disabled={isPending}>
                {isPending
                  ? isEditing
                    ? "Saving…"
                    : "Adding…"
                  : isEditing
                    ? "Save changes"
                    : "Add category"}
              </Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <Dialog open={confirmArchiveOpen} onOpenChange={handleArchiveDialogOpenChange}>
        <DialogContent role="alertdialog">
          <DialogHeader>
            <DialogTitle>Archive {editingCategory?.name}?</DialogTitle>
            <DialogDescription>
              {activeChildCount > 0
                ? `It and its ${activeChildCount} ${activeChildCount === 1 ? "sub-category" : "sub-categories"} disappear from the website menu. Past products keep their history. Unarchiving it later brings back only ${editingCategory?.name}; you unarchive the sub-categories you still need one by one.`
                : hasChildren
                  ? `It disappears from the website menu. Past products keep their history. Unarchiving it later brings back only ${editingCategory?.name}; you unarchive the sub-categories you still need one by one.`
                  : "It disappears from the website menu. Its past products keep their history, and you can unarchive it any time."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose
              render={
                <Button type="button" variant="secondary" disabled={archiveMutation.isPending} />
              }
            >
              Keep category
            </DialogClose>
            <Button
              type="button"
              variant="danger"
              disabled={archiveMutation.isPending}
              onClick={() => {
                if (editingCategory) {
                  archiveMutation.mutate({ id: editingCategory.id });
                }
              }}
            >
              {archiveMutation.isPending ? "Archiving…" : "Archive category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
