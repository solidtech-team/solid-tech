import * as React from "react";
import { CircleAlertIcon } from "lucide-react";

import { cn } from "cn";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
  type Notice,
} from "@solid-tech/ui/components/callout";

interface ErrorSummaryItem {
  /** The input's id: the message links to it. Without one the message is plain text. */
  id?: string;
  /** The field's own message, which names the field ("Enter a price above 0."). */
  message: string;
}

/**
 * DESIGN.md Callout "Error summary", at the top of a form after a failed save ("When something
 * fails" artboard).
 * - `items`: one link per wrong field (each field also shows its own `FieldError`), from
 *   `applyFieldErrors`. The summary takes focus, so a screen reader reads the list and the
 *   person follows a link to the field.
 * - `notice`: when the problem isn't about a field, `problemNotice(error, "form")`: danger, or a
 *   warning with a Wi-Fi icon when the API couldn't be reached. It sits in a polite live region
 *   (DESIGN.md "Details") and leaves focus on the button that was pressed. `children` are its
 *   optional small buttons ("Try again").
 */
function ErrorSummary({
  items = noItems,
  notice,
  title = "Check these fields, then save again.",
  children,
  className,
}: {
  items?: ErrorSummaryItem[];
  notice?: Notice;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const titleId = React.useId();
  const summary = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (items.length > 0) summary.current?.focus();
  }, [items]);

  return (
    // Empty, it only holds the live region: out of the flow, so the form leaves no gap for it.
    <div className={cn("not-has-data-[slot=error-summary]:absolute", className)}>
      {items.length > 0 && (
        <Callout
          ref={summary}
          tabIndex={-1}
          tone="danger"
          role="group"
          aria-labelledby={titleId}
          data-slot="error-summary"
          className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          <CircleAlertIcon aria-hidden />
          <CalloutTitle id={titleId}>{title}</CalloutTitle>
          <CalloutDescription>
            <ul className="flex flex-col gap-1">
              {items.map((item) => (
                <li key={item.id ?? item.message}>
                  {item.id ? (
                    <a href={`#${item.id}`} onClick={(event) => focusField(event, item.id)}>
                      {item.message}
                    </a>
                  ) : (
                    item.message
                  )}
                </li>
              ))}
            </ul>
          </CalloutDescription>
        </Callout>
      )}
      <div aria-live="polite">
        {items.length === 0 && notice && (
          <Callout
            tone={noticeTone(notice.kind)}
            role="group"
            aria-labelledby={titleId}
            data-slot="error-summary"
          >
            <NoticeIcon kind={notice.kind} />
            <CalloutTitle id={titleId}>{notice.title}</CalloutTitle>
            <CalloutDescription>{notice.description}</CalloutDescription>
            {children && <CalloutActions>{children}</CalloutActions>}
          </Callout>
        )}
      </div>
    </div>
  );
}

const noItems: ErrorSummaryItem[] = [];

// A link to an input only scrolls to it; move focus there too, so the user can type at once.
function focusField(event: React.MouseEvent, id: string | undefined) {
  const field = id ? document.getElementById(id) : null;
  if (!field) return;
  event.preventDefault();
  field.focus();
}

export { ErrorSummary, type ErrorSummaryItem };
