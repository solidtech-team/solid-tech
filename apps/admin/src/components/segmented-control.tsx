import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

// DESIGN.md "Screen patterns > Segmented control":
// surface-sunken with a line border, md radius, padding 4. Segments 36px, sm radius,
// label ink-muted; selected surface-raised + ink + shadow-border. radiogroup, arrow keys.
export function SegmentedControl<Value extends string>({
  id,
  options,
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  id?: string;
  options: ReadonlyArray<{ value: Value; label: string }>;
  value: Value;
  onChange: (next: Value) => void;
  disabled?: boolean;
  labelledBy?: string;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    const step =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? 1
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const nextIndex = (index + step + options.length) % options.length;
    onChange(options[nextIndex].value);
    buttonRefs.current[nextIndex]?.focus();
  };

  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-disabled={disabled || undefined}
      className="flex gap-1 rounded-md border border-line bg-surface-sunken p-1"
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            disabled={disabled}
            onClick={() => onChange(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "flex h-control-sm flex-1 cursor-pointer items-center justify-center rounded-sm px-3 type-label transition-control active:scale-96 motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-50",
              selected
                ? "bg-surface-raised text-ink shadow-border"
                : "bg-transparent text-ink-muted hover:text-ink",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
