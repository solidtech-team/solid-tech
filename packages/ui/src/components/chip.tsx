import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { cn } from "cn";

// DESIGN.md "Components > Chip": filter toggles. One is always selected, so pressing the selected
// chip changes nothing. The row scrolls sideways on phones; its padding keeps the hit areas and
// focus rings from being clipped.
function ChipGroup<Value extends string>({
  value,
  onValueChange,
  className,
  ...props
}: Omit<ToggleGroup.Props<Value>, "value" | "defaultValue" | "onValueChange" | "multiple"> & {
  value: Value;
  onValueChange: (value: Value) => void;
}) {
  return (
    <ToggleGroup
      data-slot="chip-group"
      value={[value]}
      onValueChange={([next]) => {
        if (next !== undefined) onValueChange(next);
      }}
      className={cn("-m-1 flex gap-2 overflow-x-auto p-1", className)}
      {...props}
    />
  );
}

function Chip({ className, ...props }: Toggle.Props<string>) {
  return (
    <Toggle
      data-slot="chip"
      className={cn(
        "hit-area-44 inline-flex h-control-sm min-w-tap-target shrink-0 cursor-pointer items-center justify-center gap-1 rounded-md border border-line bg-surface-raised px-3 type-label whitespace-nowrap text-ink transition-control select-none active:not-disabled:scale-96 disabled:cursor-not-allowed disabled:bg-surface-sunken disabled:text-ink-faint data-pressed:border-primary data-pressed:bg-primary-soft data-pressed:text-primary not-data-pressed:not-disabled:hover:bg-shelf",
        className,
      )}
      {...props}
    />
  );
}

export { Chip, ChipGroup };
