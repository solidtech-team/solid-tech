import { Button } from "@solid-tech/ui/components/button";
import { Input } from "@solid-tech/ui/components/input";
import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

const SEARCH_DEBOUNCE_MS = 250;

/**
 * A list page's search field. `value` is the search in the URL; `onSearch` gets the trimmed text
 * shortly after typing stops, or at once on Enter, Escape and Clear.
 */
export function SearchBox({
  value,
  onSearch,
  label,
  placeholder,
}: {
  value: string;
  onSearch: (query: string) => void;
  label: string;
  placeholder: string;
}) {
  const current = value.trim();
  const [draft, setDraft] = useState(value);
  // Tells a search sent from here (keep what's typed, spaces included) from one that came with
  // the URL, such as Back or a "Clear search" button elsewhere on the page.
  const lastSent = useRef(current);

  useEffect(() => {
    if (value.trim() === lastSent.current) return;
    lastSent.current = value.trim();
    setDraft(value);
  }, [value]);

  const send = (text: string) => {
    lastSent.current = text.trim();
    onSearch(text.trim());
  };

  const sendDraft = useEffectEvent(() => send(draft));
  useEffect(() => {
    if (draft.trim() === current) return;
    const timer = window.setTimeout(() => sendDraft(), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, current]);

  const clear = () => {
    setDraft("");
    send("");
  };

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault();
        send(draft);
      }}
      className="relative w-full md:max-w-md"
    >
      <SearchIcon
        aria-hidden="true"
        strokeWidth={2}
        className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-ink-muted"
      />
      <Input
        type="search"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && draft.length > 0) {
            event.preventDefault();
            clear();
          }
        }}
        maxLength={100}
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder}
        className="pr-10 pl-10 text-ellipsis"
      />
      {draft.length > 0 && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Clear search"
          onClick={clear}
          className="absolute top-1/2 right-1 -translate-y-1/2 text-ink-muted hover:text-ink"
        >
          <XIcon strokeWidth={2} aria-hidden="true" />
        </Button>
      )}
    </form>
  );
}
