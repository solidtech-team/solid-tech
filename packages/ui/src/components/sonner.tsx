import {
  CircleAlertIcon,
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  TriangleAlertIcon,
  WifiIcon,
  XIcon,
} from "lucide-react";
import { Toaster as Sonner, toast, type ExternalToast, type ToasterProps } from "sonner";

import type { Notice } from "@solid-tech/ui/components/callout";

// DESIGN.md "Screen patterns > Toast" (shadcn `sonner`, restyled; no next-themes). A short message
// after an action that has no form to show it in. Mount one <Toaster> per app, then
// `toastNotice(problemNotice(error))` for a failed request, or `toast.success(...)`, from anywhere.
// Sonner's list is an aria-live="polite" region (DESIGN.md "Details").
//
// `theme` is the app's theme; the POS and the storefront always pass "light". A light toaster
// stays light inside the dark admin, like the POS.
function Toaster({
  theme = "light",
  ...props
}: Omit<ToasterProps, "theme"> & { theme?: "light" | "dark" }) {
  return (
    <Sonner
      theme={theme}
      className={theme === "light" ? "light" : undefined}
      position="top-center"
      icons={{
        success: <CircleCheckIcon className="text-success" />,
        info: <InfoIcon className="text-ink-muted" />,
        warning: <TriangleAlertIcon className="text-warning" />,
        error: <CircleAlertIcon className="text-danger" />,
        loading: <Loader2Icon className="animate-spin text-ink-muted" />,
        close: <XIcon className="size-5" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          // One button sits beside the text. With a second one (`cancel`), both go under it.
          toast:
            "flex w-full items-start gap-3 rounded-lg bg-surface-raised px-5 py-4 text-ink shadow-pop has-data-cancel:flex-wrap has-data-cancel:*:data-content:basis-4/5 has-data-close-button:*:data-content:pr-6",
          icon: "flex size-5 shrink-0 items-center justify-center [&>svg]:size-5",
          content: "flex min-w-0 flex-1 flex-col gap-1",
          title: "type-label text-pretty",
          description: "type-body-sm text-ink-muted",
          actionButton:
            "ml-auto h-control-sm shrink-0 cursor-pointer rounded-md px-3 type-label text-primary hover:bg-primary-soft in-has-data-cancel:ml-0",
          cancelButton:
            "ml-auto h-control-sm shrink-0 cursor-pointer rounded-md px-3 type-label text-primary hover:bg-primary-soft",
          closeButton:
            "absolute top-2 right-2 grid size-control-sm cursor-pointer place-items-center rounded-md text-ink-muted hover:bg-shelf",
        },
      }}
      {...props}
    />
  );
}

/**
 * Shows a failed request's notice: an error toast, or a warning with a Wi-Fi icon when the API
 * couldn't be reached. `options` adds a button: `{ action: { label: "Try again", onClick } }`.
 */
function toastNotice({ kind, title, description }: Notice, options?: ExternalToast) {
  if (kind === "offline") {
    return toast.warning(title, {
      description,
      icon: <WifiIcon className="text-warning" />,
      ...options,
    });
  }
  return toast.error(title, { description, ...options });
}

export { Toaster, toast, toastNotice };
