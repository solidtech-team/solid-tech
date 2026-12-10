import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlertIcon, WifiIcon } from "lucide-react";
import { cn } from "cn";

// DESIGN.md "Screen patterns > Callout" (shadcn `alert`, restyled): a message inside the page,
// not over it. Lead with a 20px lucide icon; the title says what happened, the description what
// to do next. Danger is announced at once (role="alert"); the other tones politely ("status").
// The icon sits in the title's row: its 20px box matches the title's 20px line, so they centre.
const calloutVariants = cva(
  "group/callout grid w-full gap-x-3 gap-y-1 rounded-lg px-5 py-4 text-left has-[>svg]:grid-cols-[auto_1fr] *:[svg]:size-5 *:[svg]:shrink-0",
  {
    variants: {
      tone: {
        warning:
          "bg-warning-soft text-ink *:[svg]:text-warning *:data-[slot=callout-title]:text-warning",
        danger:
          "bg-danger-soft text-ink *:[svg]:text-danger *:data-[slot=callout-title]:text-danger",
        success:
          "bg-success-soft text-ink *:[svg]:text-success *:data-[slot=callout-title]:text-success",
        quiet:
          "bg-surface-sunken text-ink-muted *:[svg]:text-ink-muted *:data-[slot=callout-title]:text-ink",
      },
    },
    defaultVariants: {
      tone: "quiet",
    },
  },
);

type CalloutTone = NonNullable<VariantProps<typeof calloutVariants>["tone"]>;

function Callout({
  className,
  tone = "quiet",
  role = tone === "danger" ? "alert" : "status",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof calloutVariants>) {
  return (
    <div
      data-slot="callout"
      data-tone={tone}
      role={role}
      className={cn(calloutVariants({ tone }), className)}
      {...props}
    />
  );
}

function CalloutTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="callout-title"
      className={cn("type-label group-has-[>svg]/callout:col-start-2", className)}
      {...props}
    />
  );
}

function CalloutDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="callout-description"
      className={cn(
        "type-body-sm text-pretty group-has-[>svg]/callout:col-start-2 [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-4 [&_p:not(:last-child)]:mb-2",
        className,
      )}
      {...props}
    />
  );
}

/** Optional small buttons (`size="sm"`) under the description. */
function CalloutActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="callout-actions"
      className={cn("mt-3 flex flex-wrap gap-2 group-has-[>svg]/callout:col-start-2", className)}
      {...props}
    />
  );
}

/**
 * A failed request, as `problemNotice` from `@solid-tech/api-client` gives it: `ErrorSummary` shows
 * it on a form, `toastNotice` anywhere else. "When something fails" artboard: `offline` (the API
 * never answered) is a warning with a Wi-Fi icon; every other `problem` is danger.
 */
interface Notice {
  kind: "problem" | "offline";
  title: string;
  description: string;
}

function noticeTone(kind: Notice["kind"]): CalloutTone {
  return kind === "offline" ? "warning" : "danger";
}

function NoticeIcon({ kind, ...props }: { kind: Notice["kind"] } & React.ComponentProps<"svg">) {
  return kind === "offline" ? (
    <WifiIcon aria-hidden {...props} />
  ) : (
    <CircleAlertIcon aria-hidden {...props} />
  );
}

export {
  Callout,
  CalloutTitle,
  CalloutDescription,
  CalloutActions,
  calloutVariants,
  NoticeIcon,
  noticeTone,
  type CalloutTone,
  type Notice,
};
