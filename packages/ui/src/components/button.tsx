import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// DESIGN.md "Components > Button": one primary per screen; secondary, ghost or danger
// otherwise. Heights are control tokens; press scales to 0.96.
// Each variant sets its own border colour: a `border-transparent` in the base class would come
// after `border-line-strong` in Tailwind's CSS and hide the secondary button's border.
// `aria-disabled` repeats the `disabled` look for `focusableWhenDisabled`, which has no `disabled`.
const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border type-label whitespace-nowrap transition-control select-none active:not-disabled:not-aria-disabled:scale-96 disabled:cursor-not-allowed disabled:border-line disabled:bg-surface-sunken disabled:text-ink-faint aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:bg-surface-sunken aria-disabled:text-ink-faint [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        primary:
          "border-transparent bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed",
        secondary: "border-line-strong bg-surface-raised text-ink hover:bg-shelf",
        ghost: "border-transparent bg-transparent text-primary hover:bg-primary-soft",
        danger: "border-transparent bg-danger text-on-danger",
        link: "h-auto! min-w-0! border-transparent px-0! text-primary underline-offset-4 hover:underline",
      },
      size: {
        default:
          "h-control-md min-w-tap-target px-5 has-data-[icon=inline-start]:pl-4 has-data-[icon=inline-end]:pr-4",
        sm: "hit-area-44 h-control-sm min-w-tap-target px-3",
        lg: "h-control-lg min-w-tap-target px-6 type-body font-semibold",
        icon: "size-tap-target text-ink",
        "icon-sm": "hit-area-44 size-control-sm text-ink",
        // The round + that floats over a phone list (DESIGN.md "Button").
        floating: "size-topbar rounded-full shadow-pop [&_svg:not([class*='size-'])]:size-6",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  },
);

function Button({
  className,
  variant = "primary",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
