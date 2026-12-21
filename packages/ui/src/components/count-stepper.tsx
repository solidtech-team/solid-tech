import { NumberField } from "@base-ui/react/number-field";
import { cn } from "cn";
import { MinusIcon, PlusIcon } from "lucide-react";

import { buttonVariants } from "@solid-tech/ui/components/button";

// DESIGN.md "Screen patterns > Steppers", the Count one: 48 × 52 secondary buttons around a
// 52px input with the number in `number-md`. For whole units, never below 0. `id` goes to the
// input, so a FieldLabel can name it. `value` is null while the input is empty.
function CountStepper({
  id,
  value,
  onValueChange,
  disabled,
  readOnly,
  className,
  ...inputProps
}: Omit<NumberField.Input.Props, "value" | "defaultValue" | "onChange"> & {
  id: string;
  value: number | null;
  onValueChange: (value: number | null) => void;
}) {
  return (
    <NumberField.Root
      data-slot="count-stepper"
      id={id}
      min={0}
      format={{ maximumFractionDigits: 0, useGrouping: false }}
      value={value}
      onValueChange={(next) => onValueChange(next)}
      disabled={disabled}
      readOnly={readOnly}
      className={className}
    >
      <NumberField.Group className="flex gap-1">
        <NumberField.Decrement
          aria-label="One fewer"
          className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "w-12 px-0")}
        >
          <MinusIcon strokeWidth={2} aria-hidden="true" />
        </NumberField.Decrement>
        <NumberField.Input
          className="h-control-lg w-16 min-w-0 flex-1 rounded-md border border-line-strong bg-surface-raised px-2 text-center type-number-md text-ink transition-control focus:border-primary disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint aria-invalid:border-danger"
          {...inputProps}
        />
        <NumberField.Increment
          aria-label="One more"
          className={cn(buttonVariants({ variant: "secondary", size: "lg" }), "w-12 px-0")}
        >
          <PlusIcon strokeWidth={2} aria-hidden="true" />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  );
}

export { CountStepper };
