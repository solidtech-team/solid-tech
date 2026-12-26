import type { ProductOption, PublicProductVariant } from "@solid-tech/api-client";
import { Chip, ChipGroup } from "@solid-tech/ui/components/chip";
import {
  isOptionValueOutOfStock,
  type SelectedOptionValues,
} from "@/features/catalog/variant-selection";

/**
 * Option picker for a product's variants (STF-2, #51).
 * Out-of-stock combinations stay selectable and visually dimmed so shoppers can inspect their
 * price and see the "Out of stock" badge and disabled cart button.
 */
export function VariantPicker({
  options,
  variants,
  selectedValues,
  onSelectValue,
}: {
  options: ProductOption[];
  variants: PublicProductVariant[];
  selectedValues: SelectedOptionValues;
  onSelectValue: (optionId: number, optionValueId: number) => void;
}) {
  if (options.length === 0 || variants.length <= 1) return null;

  return (
    <div className="flex flex-col gap-4">
      {options.map((option) => {
        const currentValueId = selectedValues[option.id];
        const currentValue = option.values.find((val) => val.id === currentValueId);

        return (
          <div key={option.id} className="flex flex-col gap-2">
            <div className="flex items-baseline gap-2">
              <span className="type-label text-ink">
                {currentValue ? `${option.name}:` : option.name}
              </span>
              {currentValue ? (
                <span className="type-body-sm text-ink-muted">{currentValue.value}</span>
              ) : null}
            </div>

            <ChipGroup
              aria-label={option.name}
              value={currentValueId != null ? String(currentValueId) : ""}
              onValueChange={(next) => {
                const parsed = Number(next);
                if (!Number.isNaN(parsed)) {
                  onSelectValue(option.id, parsed);
                }
              }}
              className="flex-wrap overflow-visible"
            >
              {option.values.map((optionValue) => {
                const outOfStock = isOptionValueOutOfStock(
                  variants,
                  selectedValues,
                  option.id,
                  optionValue.id,
                );
                return (
                  <Chip
                    key={optionValue.id}
                    value={String(optionValue.id)}
                    data-soldout={outOfStock ? "" : undefined}
                    className={
                      outOfStock
                        ? "min-h-tap-target border-dashed px-4 line-through not-data-pressed:text-ink-muted"
                        : "min-h-tap-target px-4"
                    }
                  >
                    {optionValue.value}
                  </Chip>
                );
              })}
            </ChipGroup>
          </div>
        );
      })}
    </div>
  );
}
