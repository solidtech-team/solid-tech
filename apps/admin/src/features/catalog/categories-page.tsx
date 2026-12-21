import {
  getListStaffCategoriesQueryKey,
  problemNotice,
  useListStaffCategories,
  useUnarchiveCategory,
  type Category,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { Tabs, TabsList, TabsTrigger } from "@solid-tech/ui/components/tabs";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FolderIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { AddAction } from "@/components/add-action";
import { CategorySheet } from "@/features/catalog/category-sheet";
import { ProductsHeader } from "@/features/catalog/products-header";
import { cn } from "@/lib/utils";

export type CategoryTab = "active" | "archived";

interface DisplayCategoryRow {
  category: Category;
  parentName?: string;
  parentIsArchived?: boolean;
  children: Category[];
}

function buildActiveRows(activeCategories: Category[]): DisplayCategoryRow[] {
  const byId = new Map(activeCategories.map((c) => [c.id, c]));
  const childrenByParent = new Map<number, Category[]>();
  const mains: Category[] = [];
  const orphans: Category[] = [];

  for (const cat of activeCategories) {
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

  const rows: DisplayCategoryRow[] = [];
  for (const main of mains) {
    const kids = childrenByParent.get(main.id) ?? [];
    rows.push({ category: main, children: kids });
    for (const child of kids) {
      rows.push({ category: child, parentName: main.name, children: [] });
    }
  }
  for (const orphan of orphans) {
    rows.push({ category: orphan, children: [] });
  }
  return rows;
}

function formatChildrenProductSummary(directCount: number, children: Category[]): string | null {
  const withProducts = children.filter((child) => child.activeProductCount > 0);
  if (withProducts.length === 0) return null;
  const total = withProducts.reduce((sum, child) => sum + child.activeProductCount, 0);
  const names =
    withProducts.length === 1
      ? withProducts[0].name
      : withProducts.length === 2
        ? `${withProducts[0].name} and ${withProducts[1].name}`
        : `${withProducts
            .slice(0, -1)
            .map((c) => c.name)
            .join(", ")} and ${withProducts[withProducts.length - 1].name}`;
  return directCount > 0 ? `Plus ${total} in ${names}` : `${total} in ${names}`;
}

// Key Screens artboard #59 ("Admin · Categories").
export function CategoriesPage({ tab }: { tab: CategoryTab }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: "/products/categories" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [defaultParentId, setDefaultParentId] = useState<number | null>(null);

  const categoriesQuery = useListStaffCategories();
  const categories = categoriesQuery.data ?? [];
  const unarchiveMutation = useUnarchiveCategory({
    mutation: {
      onSuccess: async (unarchived) => {
        if (unarchived.parentId == null) {
          const archivedChildren = categories.filter(
            (cat) => cat.parentId === unarchived.id && !cat.isActive,
          ).length;
          if (archivedChildren > 0) {
            toast.success(`${unarchived.name} is back on the website.`, {
              description:
                archivedChildren === 1
                  ? "Its 1 sub-category stays archived; unarchive it if you still need it."
                  : `Its ${archivedChildren} sub-categories stay archived; unarchive the ones you still need.`,
            });
          }
        }
        await queryClient.invalidateQueries({ queryKey: getListStaffCategoriesQueryKey() });
      },
      onError: (error) => {
        toastNotice(problemNotice(error));
      },
    },
  });

  const { activeRows, archivedRows, activeMainCategories, activeCount, totalActiveProducts } =
    useMemo(() => {
      const active = categories.filter((c) => c.isActive);
      const archived = categories.filter((c) => !c.isActive);
      const allById = new Map(categories.map((c) => [c.id, c]));
      const mains = active.filter((c) => c.parentId == null);
      const total = active.reduce((sum, c) => sum + c.activeProductCount, 0);
      return {
        activeRows: buildActiveRows(active),
        archivedRows: archived.map<DisplayCategoryRow>((cat) => {
          const parent = cat.parentId != null ? allById.get(cat.parentId) : undefined;
          return {
            category: cat,
            parentName: parent?.name,
            parentIsArchived: parent != null && !parent.isActive,
            children: [],
          };
        }),
        activeMainCategories: mains,
        activeCount: active.length,
        totalActiveProducts: total,
      };
    }, [categories]);

  const rows = tab === "active" ? activeRows : archivedRows;
  const hasData = categoriesQuery.isSuccess;
  const subtitle = hasData
    ? `${totalActiveProducts} on sale in ${activeCount} ${activeCount === 1 ? "category" : "categories"}`
    : "Organise products on the storefront.";

  const openAddSheet = (parentId: number | null) => {
    setEditingCategory(null);
    setDefaultParentId(parentId);
    setSheetOpen(true);
  };

  const openEditSheet = (category: Category) => {
    setEditingCategory(category);
    setDefaultParentId(null);
    setSheetOpen(true);
  };

  const editingChildren =
    editingCategory == null ? [] : categories.filter((cat) => cat.parentId === editingCategory.id);
  const editingHasChildren = editingChildren.length > 0;
  const editingActiveChildCount = editingChildren.filter((child) => child.isActive).length;
  const editingBranchActiveProducts =
    editingCategory == null
      ? 0
      : editingCategory.activeProductCount +
        editingChildren.reduce((sum, child) => sum + child.activeProductCount, 0);

  const handleTabChange = (next: string) => {
    void navigate({
      search: (prev) => ({ ...prev, tab: next === "archived" ? "archived" : "active" }),
      replace: true,
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <ProductsHeader
        subtitle={subtitle}
        productsCount={hasData ? totalActiveProducts : undefined}
        categoriesCount={hasData ? activeCount : undefined}
        actions={<AddAction label="Add category" onClick={() => openAddSheet(null)} />}
      />

      {categoriesQuery.isError ? (
        <CategoriesError
          error={categoriesQuery.error}
          onRetry={() => void categoriesQuery.refetch()}
        />
      ) : (
        <Card>
          <div className="px-5 pt-2">
            <Tabs value={tab} onValueChange={handleTabChange}>
              <TabsList>
                <TabsTrigger value="active">
                  In use{" "}
                  <span className="ml-1 font-medium text-ink-muted tabular-nums">
                    {activeCount}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="archived">
                  Archived{" "}
                  <span className="ml-1 font-medium text-ink-muted tabular-nums">
                    {archivedRows.length}
                  </span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {categoriesQuery.isPending ? (
            <div className="px-5 py-8 type-body-sm text-ink-muted">Loading categories…</div>
          ) : rows.length === 0 ? (
            <EmptyCategories tab={tab} onAdd={() => openAddSheet(null)} />
          ) : (
            <>
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Category</TableHead>
                      <TableHead className="text-right">Products on sale</TableHead>
                      <TableHead className="text-right">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <CategoryRow
                        key={row.category.id}
                        row={row}
                        onAddSubCategory={openAddSheet}
                        onEdit={openEditSheet}
                        onUnarchive={(id) => unarchiveMutation.mutate({ id })}
                        unarchiving={
                          unarchiveMutation.isPending &&
                          unarchiveMutation.variables?.id === row.category.id
                        }
                      />
                    ))}
                  </TableBody>
                </Table>
              </div>

              <ul className="divide-y divide-line md:hidden">
                {rows.map((row) => (
                  <CategoryStackedRow
                    key={row.category.id}
                    row={row}
                    onAddSubCategory={openAddSheet}
                    onEdit={openEditSheet}
                    onUnarchive={(id) => unarchiveMutation.mutate({ id })}
                    unarchiving={
                      unarchiveMutation.isPending &&
                      unarchiveMutation.variables?.id === row.category.id
                    }
                  />
                ))}
              </ul>
            </>
          )}

          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              Sub-categories show inside their parent in the website menu. Archive a category from
              Edit, once nothing on sale is in it.
            </p>
          </CardFooter>
        </Card>
      )}

      <CategorySheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingCategory={editingCategory}
        hasChildren={editingHasChildren}
        activeChildCount={editingActiveChildCount}
        branchActiveProducts={editingBranchActiveProducts}
        defaultParentId={defaultParentId}
        mainCategories={activeMainCategories}
      />
    </div>
  );
}

function CategoryRow({
  row,
  onAddSubCategory,
  onEdit,
  onUnarchive,
  unarchiving,
}: {
  row: DisplayCategoryRow;
  onAddSubCategory: (parentId: number) => void;
  onEdit: (category: Category) => void;
  onUnarchive: (id: number) => void;
  unarchiving: boolean;
}) {
  const { category, parentName, parentIsArchived, children } = row;
  const isSubCategory = category.parentId != null;
  const unarchiveBlockedByParent = !category.isActive && Boolean(parentIsArchived && parentName);
  const childSummary =
    category.isActive && !isSubCategory
      ? formatChildrenProductSummary(category.activeProductCount, children)
      : null;

  return (
    <TableRow className={!category.isActive ? "text-ink-muted" : undefined}>
      <TableCell
        className={cn(
          "min-w-60 py-2 wrap-anywhere whitespace-normal",
          isSubCategory && category.isActive && "pl-12",
        )}
      >
        <div className="flex items-start gap-2">
          {isSubCategory && category.isActive && (
            <span aria-hidden="true" className="type-body-sm text-ink-faint select-none">
              └
            </span>
          )}
          <div className="min-w-0">
            <span className="block type-label">
              {category.name}
              {parentName && <span className="sr-only">, inside {parentName}</span>}
            </span>
            <span className="block type-caption text-ink-muted">
              /c/{category.slug}
              {!category.isActive && parentName ? ` · inside ${parentName}` : ""}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell className="py-2 text-right wrap-anywhere whitespace-normal tabular-nums">
        <span className="block">{category.activeProductCount}</span>
        {childSummary && <span className="block type-caption text-ink-muted">{childSummary}</span>}
      </TableCell>
      <TableCell className="py-2 text-right">
        <div className="inline-flex items-center justify-end gap-2">
          {category.isActive && !isSubCategory && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Add a sub-category inside ${category.name}`}
              onClick={() => onAddSubCategory(category.id)}
            >
              <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
              Sub-category
            </Button>
          )}
          {category.isActive ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Edit ${category.name}`}
              onClick={() => onEdit(category)}
            >
              Edit
            </Button>
          ) : (
            <>
              {unarchiveBlockedByParent && (
                <span className="min-w-28 type-caption wrap-anywhere whitespace-normal text-ink-muted">
                  Unarchive {parentName} first.
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={unarchiving || unarchiveBlockedByParent}
                aria-label={`Unarchive ${category.name}`}
                onClick={() => onUnarchive(category.id)}
              >
                {unarchiving ? "Unarchiving…" : "Unarchive"}
              </Button>
            </>
          )}
        </div>
      </TableCell>
    </TableRow>
  );
}

function CategoryStackedRow({
  row,
  onAddSubCategory,
  onEdit,
  onUnarchive,
  unarchiving,
}: {
  row: DisplayCategoryRow;
  onAddSubCategory: (parentId: number) => void;
  onEdit: (category: Category) => void;
  onUnarchive: (id: number) => void;
  unarchiving: boolean;
}) {
  const { category, parentName, parentIsArchived, children } = row;
  const isSubCategory = category.parentId != null;
  const unarchiveBlockedByParent = !category.isActive && Boolean(parentIsArchived && parentName);
  const childSummary =
    category.isActive && !isSubCategory
      ? formatChildrenProductSummary(category.activeProductCount, children)
      : null;

  return (
    <li
      className={
        isSubCategory && category.isActive
          ? "flex flex-col gap-3 py-4 pr-4 pl-8"
          : "flex flex-col gap-3 p-4"
      }
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          {isSubCategory && category.isActive && (
            <span aria-hidden="true" className="type-body-sm text-ink-faint select-none">
              └
            </span>
          )}
          <div className="min-w-0">
            <p className={!category.isActive ? "type-label text-ink-muted" : "type-label text-ink"}>
              {category.name}
              {parentName && <span className="sr-only">, inside {parentName}</span>}
            </p>
            <p className="type-caption text-ink-muted">
              /c/{category.slug}
              {!category.isActive && parentName ? ` · inside ${parentName}` : ""}
            </p>
          </div>
        </div>
        <p className="shrink-0 type-body-sm text-ink-muted tabular-nums">
          On sale <span className="font-semibold text-ink">{category.activeProductCount}</span>
        </p>
      </div>

      {childSummary && <p className="type-caption text-ink-muted">{childSummary}</p>}

      <div className="flex flex-wrap items-center justify-between gap-2">
        {category.isActive ? (
          <div className="flex flex-wrap items-center gap-2">
            {!isSubCategory && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Add a sub-category inside ${category.name}`}
                onClick={() => onAddSubCategory(category.id)}
              >
                <PlusIcon className="size-4" strokeWidth={2} aria-hidden="true" />
                Sub-category
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Edit ${category.name}`}
              onClick={() => onEdit(category)}
            >
              Edit
            </Button>
          </div>
        ) : (
          <>
            {unarchiveBlockedByParent ? (
              <span className="type-caption text-ink-muted">Unarchive {parentName} first.</span>
            ) : (
              <span />
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={unarchiving || unarchiveBlockedByParent}
              aria-label={`Unarchive ${category.name}`}
              onClick={() => onUnarchive(category.id)}
            >
              {unarchiving ? "Unarchiving…" : "Unarchive"}
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

function EmptyCategories({ tab, onAdd }: { tab: CategoryTab; onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <FolderIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-section-title text-ink">
        {tab === "active" ? "No categories yet" : "No archived categories"}
      </p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {tab === "active"
          ? "Add your first category so products can be grouped on the storefront."
          : "Categories you archive appear here and can be brought back any time."}
      </p>
      {tab === "active" && (
        <Button type="button" variant="secondary" onClick={onAdd} className="mt-2">
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Add category
        </Button>
      )}
    </div>
  );
}

function CategoriesError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const notice = problemNotice(error);
  return (
    <Callout tone={noticeTone(notice.kind)}>
      <NoticeIcon kind={notice.kind} strokeWidth={2} />
      <CalloutTitle>{notice.title}</CalloutTitle>
      <CalloutDescription>{notice.description}</CalloutDescription>
      <CalloutActions>
        <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </CalloutActions>
    </Callout>
  );
}
