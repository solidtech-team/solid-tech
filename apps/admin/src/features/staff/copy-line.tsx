import { Button } from "@solid-tech/ui/components/button";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

// DESIGN.md "Screen patterns > Copy line":
// Text in a surface-sunken box + a Copy button that reads "Copied" for 2s (aria-live).
export function CopyLine({ value, label }: { value: string; label: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2 rounded-md border border-line bg-surface-sunken px-3 py-2">
        <code
          aria-label={label}
          className="min-w-0 flex-1 overflow-x-auto type-label text-ink select-all"
        >
          {value}
        </code>
        <Button type="button" variant="secondary" size="sm" onClick={() => void handleCopy()}>
          {status === "copied" ? (
            <CheckIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          ) : (
            <CopyIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
          )}
          <span aria-live="polite">{status === "copied" ? "Copied" : "Copy"}</span>
        </Button>
      </div>
      {status === "failed" && (
        <p className="type-caption text-ink-muted">
          Couldn't copy automatically. Select the text above and copy it by hand.
        </p>
      )}
    </div>
  );
}
