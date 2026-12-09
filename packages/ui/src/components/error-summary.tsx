import * as React from "react";
import { CircleAlertIcon } from "lucide-react";

import { Callout, CalloutDescription, CalloutTitle } from "@solid-tech/ui/components/callout";

interface ErrorSummaryItem {
  /** The input's id: the item links to it. Without one the item is plain text. */
  id?: string;
  /** The field's label as the form shows it. */
  label: string;
  message: string;
}

/**
 * DESIGN.md Callout "Error summary": a danger Callout at the top of a form after a failed submit,
 * one link per wrong field (each field also shows its own `FieldError`). Takes focus when new
 * errors arrive, so the page scrolls to it and keyboard users can jump to each field. Renders an
 * empty polite live region while there is nothing to show (DESIGN.md "Details").
 */
function ErrorSummary({
  items,
  title = "Check these fields, then try again.",
  className,
}: {
  items: ErrorSummaryItem[];
  title?: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();

  React.useEffect(() => {
    if (items.length > 0) ref.current?.focus();
  }, [items]);

  return (
    <div aria-live="polite" className={className}>
      {items.length > 0 && (
        <Callout
          ref={ref}
          tone="danger"
          role="group"
          aria-labelledby={titleId}
          tabIndex={-1}
          data-slot="error-summary"
        >
          <CircleAlertIcon aria-hidden />
          <CalloutTitle id={titleId}>{title}</CalloutTitle>
          <CalloutDescription>
            <ul className="flex flex-col gap-1">
              {items.map((item) => (
                <li key={item.id ?? item.label}>
                  {item.id ? (
                    <a href={`#${item.id}`} onClick={(event) => focusField(event, item.id)}>
                      {item.label}
                    </a>
                  ) : (
                    <span className="font-semibold">{item.label}</span>
                  )}
                  : {item.message}
                </li>
              ))}
            </ul>
          </CalloutDescription>
        </Callout>
      )}
    </div>
  );
}

// A link to an input only scrolls to it; move focus there too, so the user can type at once.
function focusField(event: React.MouseEvent, id: string | undefined) {
  const field = id ? document.getElementById(id) : null;
  if (!field) return;
  event.preventDefault();
  field.focus();
}

export { ErrorSummary, type ErrorSummaryItem };
