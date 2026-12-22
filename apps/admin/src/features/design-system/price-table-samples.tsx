import { Badge } from "@solid-tech/ui/components/badge";
import { Card } from "@solid-tech/ui/components/card";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Price } from "@solid-tech/ui/components/price";
import { Skeleton } from "@solid-tech/ui/components/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@solid-tech/ui/components/table";

const PRICES = [
  { label: "One price", amount: "$29.00" },
  { label: "Prices differ", amount: "$29.00", from: true },
  { label: "Old price", amount: "$29.00", was: "$35.00" },
  { label: "All three", amount: "$1,234.00", from: true, was: "$1,350.00" },
];

export function PriceSample() {
  return (
    <div className="grid gap-6 md:grid-cols-3">
      {(["table", "card", "large"] as const).map((size) => (
        <dl key={size} className="flex flex-col gap-3">
          {PRICES.map(({ label, ...price }) => (
            <div key={label} className="flex flex-col gap-1">
              <dt className="type-caption text-ink-muted">
                {label}, {size}
              </dt>
              <dd>
                <Price size={size} {...price} />
              </dd>
            </div>
          ))}
        </dl>
      ))}
    </div>
  );
}

const LONG_NAME =
  "Extra long product name for a mechanical keyboard with a wrist rest and coiled cable";

/** Every kind of column, with the longest name, badge and note (DESIGN.md "Keeping things apart"). */
export function NumberTableSample() {
  return (
    <>
      <PhoneNote />
      <Card className="max-md:hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-2/5">Product</TableHead>
              <TableHead>Delivery fee</TableHead>
              <TableHead numeric>On hand</TableHead>
              <TableHead numeric>Price</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell className="whitespace-normal wrap-anywhere">
                <div className="flex items-center gap-3">
                  <PhotoTile className="size-10 rounded-sm" />
                  <span className="line-clamp-2 type-label" title={LONG_NAME}>
                    {LONG_NAME}
                  </span>
                </div>
              </TableCell>
              <TableCell>By method</TableCell>
              <TableCell numeric>1,234</TableCell>
              <TableCell numeric>
                <Price size="table" amount="$1,234.00" from />
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="whitespace-normal wrap-anywhere">
                <div className="flex items-center gap-3">
                  <PhotoTile className="size-10 rounded-sm" />
                  <span className="type-label">Kemove K87</span>
                </div>
              </TableCell>
              <TableCell>$2.00 flat</TableCell>
              <TableCell numeric>
                <span className="inline-flex items-center gap-3">
                  <Badge tone="danger">Out of stock</Badge>0
                </span>
              </TableCell>
              <TableCell numeric>
                <Price size="table" amount="$29.00" />
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
      <p className="max-w-xl type-body-sm text-ink-muted">
        The wrong order on purpose: a text column after a number column gets 48px, so it stays
        readable. Real tables put number columns last.
      </p>
      {/* Wrong on purpose, so `pnpm design:check` leaves it alone. */}
      <Card data-design-check-ignore className="max-md:hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead numeric>Stock after</TableHead>
              <TableHead>Note</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <TableRow>
              <TableCell>21 Dec 2026, 16:20</TableCell>
              <TableCell numeric>22</TableCell>
              <TableCell>1 missing after Sunday count</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      </Card>
    </>
  );
}

/** Real screens show a table from 768px and stacked rows below it, so the samples do too. */
export function PhoneNote() {
  return (
    <p className="type-body-sm text-ink-muted md:hidden">
      Tables show from 768px. Below it, each screen has stacked rows.
    </p>
  );
}

export function SkeletonSample() {
  return (
    <div className="flex max-w-md items-center gap-3">
      <Skeleton className="size-10" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-4 w-3/5" />
        <Skeleton className="h-3 w-1/4" />
      </div>
    </div>
  );
}
