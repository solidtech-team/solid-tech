import { TriangleAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** For a photo whose square is under 800px. It can still be used. */
export function SmallPhotoWarning({
  fileName,
  className,
}: {
  fileName?: string;
  className?: string;
}) {
  return (
    <p className={cn("flex items-start gap-1 type-caption text-warning", className)}>
      <TriangleAlertIcon className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">
        {fileName && `${fileName}: `}This photo is small and may look blurry. Use a bigger one if
        you have it.
      </span>
    </p>
  );
}
