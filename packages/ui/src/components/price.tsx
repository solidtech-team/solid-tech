import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const amountVariants = cva("", {
  variants: {
    size: {
      table: "type-label tabular-nums",
      card: "type-price",
      large: "type-price-lg",
    },
  },
});

// DESIGN.md "Price": the only place that draws an amount with a word or an old price beside it.
// 8px between the parts, on one baseline. `amount` and `was` are formatted ("$29.00"); `from`
// means the variants' prices differ. The amount takes the text colour around it.
function Price({
  amount,
  from = false,
  was,
  size,
  className,
}: {
  amount: string;
  from?: boolean;
  was?: string;
  size: NonNullable<VariantProps<typeof amountVariants>["size"]>;
  className?: string;
}) {
  const amountText = <span className={amountVariants({ size })}>{amount}</span>;

  return (
    <span data-slot="price" className={cn("relative inline-block whitespace-nowrap", className)}>
      {from || was ? (
        <>
          {/* One phrase for a screen reader, which would stop at each part of the row below. */}
          <span className="sr-only select-none">
            {`${from ? "From " : ""}${amount}${was ? `, was ${was}` : ""}`}
          </span>
          <span aria-hidden="true" className="inline-flex items-baseline gap-2">
            {from && <span className="type-body-sm text-ink-muted">From</span>}
            {amountText}
            {was && <s className="type-body-sm font-medium text-ink-muted tabular-nums">{was}</s>}
          </span>
        </>
      ) : (
        amountText
      )}
    </span>
  );
}

export { Price };
