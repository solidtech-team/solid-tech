import { Price } from "@solid-tech/ui/components/price";
import { formatKhr, formatUsd } from "@/lib/format";

/** What is left to pay in dollars, and the riel the API suggests for it: two rows of a `dl`. */
export function LeftToPay({
  leftToPay,
  leftToPayKhr,
}: {
  leftToPay: string;
  leftToPayKhr: string;
}) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-6">
        <dt className="type-section-title">Left to pay</dt>
        <dd>
          <Price size="large" amount={formatUsd(leftToPay)} />
        </dd>
      </div>
      {leftToPayKhr !== "0" && (
        <div className="flex items-baseline justify-between gap-6 text-ink-muted">
          <dt className="type-body-sm">In KHR</dt>
          <dd className="type-khr-lg">{formatKhr(leftToPayKhr)}</dd>
        </div>
      )}
    </>
  );
}
