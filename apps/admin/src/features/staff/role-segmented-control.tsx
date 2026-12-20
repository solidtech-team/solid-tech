import type { StaffRole } from "@solid-tech/api-client";
import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

const ROLE_OPTIONS: ReadonlyArray<{ value: StaffRole; label: string }> = [
  { value: "employee", label: "Employee" },
  { value: "admin", label: "Admin" },
];

// DESIGN.md "Screen patterns > Segmented control":
// surface-sunken with a line border, md radius, padding 4. Segments 36px, sm radius,
// label ink-muted; selected surface-raised + ink + shadow-border. radiogroup, arrow keys.
export function RoleSegmentedControl({
  id,
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  id?: string;
  value: StaffRole;
  onChange: (next: StaffRole) => void;
  disabled?: boolean;
  labelledBy?: string;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    if (
      event.key === "ArrowRight" ||
      event.key === "ArrowDown" ||
      event.key === "ArrowLeft" ||
      event.key === "ArrowUp"
    ) {
      event.preventDefault();
      const nextIndex = (index + 1) % ROLE_OPTIONS.length;
      onChange(ROLE_OPTIONS[nextIndex].value);
      buttonRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div
      id={id}
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-disabled={disabled || undefined}
      className="flex gap-1 rounded-md border border-line bg-surface-sunken p-1"
    >
      {ROLE_OPTIONS.map((option, index) => {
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
