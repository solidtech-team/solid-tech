import {
  getListStaffCategoriesQueryKey,
  problemNotice,
  useListStaffCategories,
  useUnarchiveCategory,
  type Category,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import { Card, CardFooter } from "@solid-tech/ui/components/card";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import { toast, toastNotice } from "@solid-tech/ui/components/sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FolderIcon, PlusIcon } from "lucide-react";
import { useMemo, useRef, useState, type MouseEvent } from "react";
import { AddAction } from "@/components/add-action";
import { ListSkeleton } from "@/components/list-skeleton";
import { LoadError } from "@/components/load-error";
import { CategorySheet } from "@/features/catalog/category-sheet";
import { ProductsHeader } from "@/features/catalog/products-header";
import { formatCount } from "@/lib/format";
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
  return `${total} ${directCount > 0 ? "more " : ""}on sale in ${names}`;
}

// Key Screens artboard #59 ("Admin · Categories").
export function CategoriesPage({ tab }: { tab: CategoryTab }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate({ from: "/products/categories" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  const [defaultParentId, setDefaultParentId] = useState<number | null>(null);

  const titleRef = useRef<HTMLHeadingElement>(null);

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
        // Its row goes away, and the pressed button with it.
        titleRef.current?.focus({ preventScroll: true });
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
  const hasData = categoriesQuery.data !== undefined;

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

  const rowActions = {
    onAddSubCategory: openAddSheet,
    onEdit: openEditSheet,
    onUnarchive: (id: number) => unarchiveMutation.mutate({ id }),
    unarchivingId: unarchiveMutation.isPending ? unarchiveMutation.variables.id : null,
  };

  return (
    <div className="flex flex-col gap-4">
      <ProductsHeader
        titleRef={titleRef}
        productsCount={hasData ? totalActiveProducts : undefined}
        categoriesCount={hasData ? activeCount : undefined}
        actions={<AddAction label="Add category" onClick={() => openAddSheet(null)} />}
      />

      <Card>
        <div className="border-b border-line px-4 py-3 md:px-5">
          <ChipGroup
            aria-label="Show"
            value={tab}
            onValueChange={(next) => void navigate({ search: { tab: next }, replace: true })}
          >
            <Chip value="active">
              In use {hasData && <span className="font-medium tabular-nums">{activeCount}</span>}
            </Chip>
            <Chip value="archived">
              Archived{" "}
              {hasData && <span className="font-medium tabular-nums">{archivedRows.length}</span>}
            </Chip>
          </ChipGroup>
        </div>

        {categoriesQuery.isError && (
          <LoadError
            error={categoriesQuery.error}
            isStale={hasData}
            isRetrying={categoriesQuery.isFetching}
            onRetry={() => void categoriesQuery.refetch()}
          />
        )}
        {categoriesQuery.isError && !hasData ? null : !hasData ? (
          <ListSkeleton
            label="Loading categories…"
            header={<CategoriesTableHead />}
            columns={[{ numeric: true }, { numeric: true }]}
            photo={false}
          />
        ) : rows.length === 0 ? (
          <EmptyCategories tab={tab} onAdd={() => openAddSheet(null)} />
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <CategoriesTableHead />
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <CategoryRow key={row.category.id} row={row} {...rowActions} />
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className="divide-y divide-line md:hidden">
              {rows.map((row) => (
                <CategoryStackedRow key={row.category.id} row={row} {...rowActions} />
              ))}
            </ul>
          </>
        )}

        {hasData && (
          <CardFooter className="justify-start">
            <p className="type-body-sm text-pretty text-ink-muted">
              {tab === "active"
                ? "Sub-categories show inside their parent in the website menu. Open a category to rename or archive it."
                : "Archived categories don’t show on the website. Unarchive one to change it."}
            </p>
          </CardFooter>
        )}
      </Card>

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

function CategoriesTableHead() {
  return (
    <TableRow>
      <TableHead className="w-full">Category</TableHead>
      <TableHead numeric>Products on sale</TableHead>
      <TableHead>
        <span className="sr-only">Actions</span>
      </TableHead>
    </TableRow>
  );
}

interface CategoryRowProps {
  row: DisplayCategoryRow;
  onAddSubCategory: (parentId: number) => void;
  onEdit: (category: Category) => void;
  onUnarchive: (id: number) => void;
  unarchivingId: number | null;
}

/**
 * The whole row opens the category. An archived one doesn't: its main category may be archived too,
 * and then a save is refused. It is unarchived first.
 */
function rowClick({ row, onEdit }: Pick<CategoryRowProps, "row" | "onEdit">) {
  if (!row.category.isActive) return undefined;
  return (event: MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest("a, button")) return;
    if (window.getSelection()?.toString()) return;
    onEdit(row.category);
  };
}

function CategoryRow({ row, ...actions }: CategoryRowProps) {
  const { category } = row;
  const isIndented = category.isActive && category.parentId != null;
  return (
    <TableRow
      onClick={rowClick({ row, onEdit: actions.onEdit })}
      className={category.isActive ? "cursor-pointer hover:bg-shelf" : "text-ink-muted"}
    >
      <TableCell className="min-w-60 whitespace-normal wrap-anywhere">
        <div className={cn(isIndented && "pl-6")}>
          <CategoryName row={row} onEdit={actions.onEdit} />
        </div>
      </TableCell>
      <TableCell numeric>{formatCount(category.activeProductCount)}</TableCell>
      <TableCell>
        <div className="flex items-center justify-end gap-2">
          <CategoryAction row={row} {...actions} />
        </div>
      </TableCell>
    </TableRow>
  );
}

function CategoryStackedRow({ row, ...actions }: CategoryRowProps) {
  const { category } = row;
  const isIndented = category.isActive && category.parentId != null;
  return (
    <li
      onClick={rowClick({ row, onEdit: actions.onEdit })}
      className={cn(
        "flex items-center justify-between gap-3 p-4",
        isIndented && "pl-10",
        category.isActive ? "cursor-pointer" : "text-ink-muted",
      )}
    >
      <div className="min-w-0 wrap-anywhere">
        <CategoryName row={row} onEdit={actions.onEdit} />
        <p className="type-body-sm text-ink-muted tabular-nums">
          On sale {formatCount(category.activeProductCount)}
        </p>
      </div>
      <div className="shrink-0">
        <CategoryAction row={row} {...actions} />
      </div>
    </li>
  );
}

/**
 * The name, which opens the category, and what its sub-categories or its parent add to it. Under an
 * archived main category it also says why Unarchive is off, rather than beside the button, where the
 * words would make a text column after the numbers.
 */
function CategoryName({ row, onEdit }: Pick<CategoryRowProps, "row" | "onEdit">) {
  const { category, parentName, parentIsArchived, children } = row;
  const isMain = category.parentId == null;
  const detail = !category.isActive
    ? parentName && `Inside ${parentName}`
    : isMain && formatChildrenProductSummary(category.activeProductCount, children);
  return (
    <>
      {category.isActive ? (
        <button
          type="button"
          aria-label={`Edit ${category.name}${parentName ? `, inside ${parentName}` : ""}`}
          onClick={() => onEdit(category)}
          className="cursor-pointer text-left type-label hover:text-primary"
        >
          {category.name}
        </button>
      ) : (
        <span className="block type-label">{category.name}</span>
      )}
      {detail && <span className="block type-caption text-ink-muted">{detail}</span>}
      {parentIsArchived && !category.isActive && (
        <span id={`unarchive-first-${category.id}`} className="block type-caption text-ink-muted">
          Unarchive {parentName} first.
        </span>
      )}
    </>
  );
}

/** A row's one button. A sub-category in use has none. */
function CategoryAction({
  row,
  onAddSubCategory,
  onUnarchive,
  unarchivingId,
}: Omit<CategoryRowProps, "onEdit">) {
  const { category, parentIsArchived } = row;
  if (category.isActive) {
    return (
      category.parentId == null && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Add a sub-category inside ${category.name}`}
          onClick={() => onAddSubCategory(category.id)}
        >
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Sub-category
        </Button>
      )
    );
  }

  const isUnarchiving = unarchivingId === category.id;
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={isUnarchiving || parentIsArchived}
      aria-describedby={parentIsArchived ? `unarchive-first-${category.id}` : undefined}
      focusableWhenDisabled={isUnarchiving}
      aria-label={`Unarchive ${category.name}`}
      onClick={() => onUnarchive(category.id)}
    >
      {isUnarchiving ? "Unarchiving…" : "Unarchive"}
    </Button>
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
