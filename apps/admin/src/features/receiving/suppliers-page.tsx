import { problemNotice, useListSuppliers, type Supplier } from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { Input } from "@solid-tech/ui/components/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";
import { useNavigate } from "@tanstack/react-router";
import { PlusIcon, SearchIcon, TruckIcon } from "lucide-react";
import { useState } from "react";
import { StockShell } from "@/features/receiving/stock-panel";
import { formatDisplayPhone, formatShortDate } from "@/features/receiving/supplier-format";
import { SupplierSheet } from "@/features/receiving/supplier-sheet";

// Key Screens artboard #61 ("Admin · Stock, Suppliers tab").
export function SuppliersPage({ query }: { query: string }) {
  const navigate = useNavigate({ from: "/stock/suppliers" });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);

  const openAddSheet = () => {
    setEditingSupplier(null);
    setSheetOpen(true);
  };

  const openEditSheet = (supplier: Supplier) => {
    setEditingSupplier(supplier);
    setSheetOpen(true);
  };

  const suppliersQuery = useListSuppliers(query ? { q: query } : undefined);
  const suppliers = suppliersQuery.data ?? [];
  const hasData = suppliersQuery.isSuccess;

  const handleSearchChange = (value: string) => {
    void navigate({
      search: (prev) => ({ ...prev, q: value || undefined }),
      replace: true,
    });
  };

  return (
    <StockShell
      subtitle="Keep supplier contacts ready for stock arrivals."
      suppliersCount={hasData ? suppliers.length : undefined}
      footerNote="“Default for” counts the products that fill in this supplier on a new arrival. Staff pick the real supplier on each arrival line."
    >
      <div className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <SearchIcon
            aria-hidden="true"
            strokeWidth={2}
            className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-muted"
          />
          <Input
            type="search"
            value={query}
            onChange={(event) => handleSearchChange(event.target.value)}
            placeholder="Search by name, phone or Telegram..."
            aria-label="Search suppliers by name, phone or Telegram"
            className="pl-10"
          />
        </div>
        <Button type="button" variant="secondary" onClick={openAddSheet}>
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Add supplier
        </Button>
      </div>

      {suppliersQuery.isError ? (
        <div className="px-5 pb-5">
          <SuppliersError
            error={suppliersQuery.error}
            onRetry={() => void suppliersQuery.refetch()}
          />
        </div>
      ) : suppliersQuery.isPending ? (
        <div className="px-5 py-8 type-body-sm text-ink-muted">Loading suppliers…</div>
      ) : suppliers.length === 0 ? (
        <EmptySuppliers query={query} onAdd={openAddSheet} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Supplier</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Telegram</TableHead>
              <TableHead className="text-right">Default for</TableHead>
              <TableHead>Last arrival</TableHead>
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {suppliers.map((supplier) => (
              <SupplierRow key={supplier.id} supplier={supplier} onEdit={openEditSheet} />
            ))}
          </TableBody>
        </Table>
      )}

      <SupplierSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        editingSupplier={editingSupplier}
      />
    </StockShell>
  );
}

function SupplierRow({
  supplier,
  onEdit,
}: {
  supplier: Supplier;
  onEdit: (supplier: Supplier) => void;
}) {
  return (
    <TableRow>
      <TableCell className="py-2">
        <span className="block type-label text-ink">{supplier.name}</span>
        <span className="block max-w-md type-caption text-pretty text-ink-muted">
          {supplier.note || "No note"}
        </span>
      </TableCell>
      <TableCell className="py-2 whitespace-nowrap tabular-nums">
        {supplier.phone ? (
          <a href={`tel:${supplier.phone}`} className="text-primary no-underline hover:underline">
            {formatDisplayPhone(supplier.phone)}
          </a>
        ) : (
          <span className="text-ink-muted">—</span>
        )}
      </TableCell>
      <TableCell className="py-2 whitespace-nowrap">
        {supplier.telegram ? (
          <a
            href={`https://t.me/${supplier.telegram}`}
            target="_blank"
            rel="noreferrer"
            className="text-primary no-underline hover:underline"
          >
            @{supplier.telegram}
          </a>
        ) : (
          <span className="text-ink-muted">—</span>
        )}
      </TableCell>
      <TableCell className="py-2 text-right tabular-nums">{supplier.defaultProductCount}</TableCell>
      <TableCell className="py-2 whitespace-nowrap text-ink-muted tabular-nums">
        {formatShortDate(supplier.lastArrivalAt)}
      </TableCell>
      <TableCell className="py-2 text-right">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`Edit ${supplier.name}`}
          onClick={() => onEdit(supplier)}
        >
          Edit
        </Button>
      </TableCell>
    </TableRow>
  );
}

function EmptySuppliers({ query, onAdd }: { query: string; onAdd: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <span
        aria-hidden="true"
        className="grid size-14 place-items-center rounded-full bg-shelf text-ink-muted"
      >
        <TruckIcon className="size-6" strokeWidth={2} />
      </span>
      <p className="type-title text-ink">
        {query ? "No suppliers match that search" : "No suppliers yet"}
      </p>
      <p className="max-w-sm type-body-sm text-pretty text-ink-muted">
        {query
          ? "Check the spelling, or search by part of a phone number or Telegram username."
          : "Add your first supplier so staff can pick who sent each stock arrival."}
      </p>
      {!query && (
        <Button onClick={onAdd} className="mt-2">
          <PlusIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          Add supplier
        </Button>
      )}
    </div>
  );
}

function SuppliersError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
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
