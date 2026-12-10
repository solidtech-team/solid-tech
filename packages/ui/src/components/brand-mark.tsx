import { cn } from "cn";
import markSrc from "../assets/solid-tech-mark.png";

// DESIGN.md "Logo": the cube's side faces are white, so it always sits on a ground darker
// than white (shelf-deep by default). Never redraw or recolour the mark.
export function BrandMark({
  className,
  size = "tile",
}: {
  className?: string;
  size?: "tile" | "topbar";
}) {
  if (size === "topbar") {
    return (
      <img
        src={markSrc}
        alt=""
        aria-hidden="true"
        width={240}
        height={256}
        className={cn("h-8 w-auto select-none", className)}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-md bg-shelf-deep select-none",
        className,
      )}
    >
      <img src={markSrc} alt="" width={240} height={256} className="h-6.5 w-auto" />
    </span>
  );
}
