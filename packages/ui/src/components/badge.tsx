import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// DESIGN.md "Components > Badge": one to three words of state. The word carries the
// meaning; a 6px dot in the text colour leads, except on deal and plain badges.
// Manrope's line box centre is ~1px above the middle of its letters, so the dot moves down 1px
// to sit level with the text.
const badgeVariants = cva(
  "inline-flex h-6 w-fit shrink-0 items-center gap-1 rounded-sm px-2 type-caption font-semibold whitespace-nowrap before:size-1.5 before:translate-y-px before:rounded-full before:bg-current [&>svg]:size-4",
  {
    variants: {
      tone: {
        success: "bg-success-soft text-success",
        warning: "bg-warning-soft text-warning",
        danger: "bg-danger-soft text-danger",
        brand: "bg-primary-soft text-primary",
        neutral: "bg-surface-sunken text-ink-muted",
        deal: "bg-kraft text-on-kraft before:hidden",
      },
      plain: {
        true: "before:hidden",
      },
    },
    defaultVariants: {
      tone: "neutral",
    },
  },
);

function Badge({
  className,
  tone = "neutral",
  plain,
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ tone, plain }), className),
      },
      props,
    ),
    render,
    state: {
      slot: "badge",
      tone,
    },
  });
}

export { Badge, badgeVariants };
