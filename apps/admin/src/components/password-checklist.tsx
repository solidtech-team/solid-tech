import { CheckCircle2Icon, CircleIcon } from "lucide-react";
import { evaluatePassword } from "@/lib/password-rules";
import { cn } from "@/lib/utils";

// DESIGN.md "Screen patterns > Password checklist":
// Grid of rules, body-sm weight 500; unmet ink-muted circle, met success check (fade 150ms),
// announced politely.
export function PasswordChecklist({ value }: { value: string }) {
  const checks = evaluatePassword(value);
  const rules = [
    { key: "length", label: "At least 8 characters", met: checks.minLength },
    { key: "upper", label: "One uppercase letter", met: checks.hasUpper },
    { key: "lower", label: "One lowercase letter", met: checks.hasLower },
    { key: "digit", label: "One number", met: checks.hasDigit },
    { key: "symbol", label: "One symbol", met: checks.hasSymbol },
  ] as const;

  const metCount = rules.filter((rule) => rule.met).length;

  return (
    <div className="flex flex-col gap-2">
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" aria-label="Password requirements">
        {rules.map((rule) => (
          <li
            key={rule.key}
            className={cn(
              "flex items-center gap-2 type-body-sm font-medium transition-colors duration-150",
              rule.met ? "text-ink" : "text-ink-muted",
            )}
          >
            {rule.met ? (
              <CheckCircle2Icon
                className="size-4 shrink-0 animate-in text-success duration-150 fade-in"
                strokeWidth={2}
                aria-hidden="true"
              />
            ) : (
              <CircleIcon
                className="size-4 shrink-0 text-ink-muted"
                strokeWidth={2}
                aria-hidden="true"
              />
            )}
            <span>{rule.label}</span>
          </li>
        ))}
      </ul>
      {!checks.maxBytes && (
        <p className="type-caption text-danger">Keep passwords within 72 bytes.</p>
      )}
      <span className="sr-only" aria-live="polite">
        {value.length > 0 ? `${metCount} of ${rules.length} password rules met.` : ""}
      </span>
    </div>
  );
}
