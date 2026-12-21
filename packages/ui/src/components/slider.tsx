import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "cn";

// One value on a 4px track. The thumb is 20px and answers a 44px tap (DESIGN.md "Layout"). The
// focus ring is on the thumb, because the input that takes focus is hidden inside it.
function Slider({
  className,
  "aria-label": ariaLabel,
  ...props
}: SliderPrimitive.Root.Props<number> & { "aria-label": string }) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      className={cn("w-full", className)}
      thumbAlignment="edge"
      {...props}
    >
      <SliderPrimitive.Control className="flex h-control-md w-full cursor-pointer touch-none items-center select-none data-disabled:cursor-not-allowed">
        <SliderPrimitive.Track
          data-slot="slider-track"
          className="h-1 w-full rounded-full bg-line-strong"
        >
          <SliderPrimitive.Indicator
            data-slot="slider-range"
            className="rounded-full bg-primary in-data-disabled:bg-ink-faint"
          />
          <SliderPrimitive.Thumb
            data-slot="slider-thumb"
            aria-label={ariaLabel}
            className="size-5 rounded-full border-2 border-primary bg-surface-raised shadow-border after:absolute after:-inset-3 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus-ring data-disabled:border-ink-faint"
          />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
