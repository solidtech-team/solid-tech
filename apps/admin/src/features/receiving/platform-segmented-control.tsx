import type { ChinaPlatform } from "@solid-tech/api-client";
import { useRef, type KeyboardEvent } from "react";
import { CHINA_PLATFORM_OPTIONS } from "@/features/receiving/platform-labels";
import { cn } from "@/lib/utils";

// DESIGN.md "Screen patterns > Segmented control":
// surface-sunken with a line border, md radius, padding 4. Segments 36px, sm radius,
// label ink-muted; selected surface-raised + ink + shadow-border. radiogroup, arrow keys.
export function PlatformSegmentedControl({
  id,
  value,
  onChange,
  disabled,
  labelledBy,
}: {
  id?: string;
  value: ChinaPlatform;
  onChange: (next: ChinaPlatform) => void;
  disabled?: boolean;
  labelledBy?: string;
}) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      event.preventDefault();
      const nextIndex = (index + 1) % CHINA_PLATFORM_OPTIONS.length;
      onChange(CHINA_PLATFORM_OPTIONS[nextIndex].value);
      buttonRefs.current[nextIndex]?.focus();
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      event.preventDefault();
      const prevIndex = (index - 1 + CHINA_PLATFORM_OPTIONS.length) % CHINA_PLATFORM_OPTIONS.length;
      onChange(CHINA_PLATFORM_OPTIONS[prevIndex].value);
      buttonRefs.current[prevIndex]?.focus();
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
      {CHINA_PLATFORM_OPTIONS.map((option, index) => {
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
