import * as React from "react";
import { CircleAlertIcon } from "lucide-react";

import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";

interface ErrorSummaryItem {
  /** The input's id: the message links to it. Without one the message is plain text. */
  id?: string;
  /** The field's own message, which names the field ("Enter a price above 0."). */
  message: string;
}

/**
 * DESIGN.md Callout "Error summary": a danger Callout at the top of a form after a failed submit,
 * one link per wrong field (each field also shows its own `FieldError`).
 *
 * Accessibility (Web Interface Guidelines): it sits in a polite live region, so screen readers
 * read it once it appears, and focus moves to the first wrong field in the form, so the user can
 * fix it straight away.
 */
function ErrorSummary({
  items,
  title = "Check these fields, then save again.",
  className,
}: {
  items: ErrorSummaryItem[];
  title?: string;
  className?: string;
}) {
  const titleId = React.useId();

  React.useEffect(() => {
    firstInPage(items.map((item) => (item.id ? document.getElementById(item.id) : null)))?.focus();
  }, [items]);

  return (
    <div aria-live="polite" className={className}>
      {items.length > 0 && (
        <Callout tone="danger" role="group" aria-labelledby={titleId} data-slot="error-summary">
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
    </div>
  );
}

// The element that comes first in the page, whatever order the server listed the fields in.
function firstInPage(elements: (HTMLElement | null)[]) {
  return elements
    .filter((element) => element !== null)
    .sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))[0];
}

// A link to an input only scrolls to it; move focus there too, so the user can type at once.
function focusField(event: React.MouseEvent, id: string | undefined) {
  const field = id ? document.getElementById(id) : null;
  if (!field) return;
  event.preventDefault();
  field.focus();
}

export { ErrorSummary, type ErrorSummaryItem };
