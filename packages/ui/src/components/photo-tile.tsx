import * as React from "react";
import { cn } from "cn";

// DESIGN.md "Product card" and "Photo tiles": a square product photo with the photo-edge outline.
// Photos are stored square, so they fill the tile. The shelf shows only while a photo loads, or
// with the box outline when there is no photo.
function PhotoTile({
  src,
  alt = "",
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & { src?: string | null; alt?: string }) {
  return (
    <span
      data-slot="photo-tile"
      className={cn(
        "relative grid aspect-square shrink-0 place-items-center overflow-hidden rounded-md bg-shelf text-line-strong",
        className,
      )}
      {...props}
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          decoding="async"
          draggable={false}
          className="size-full object-cover"
        />
      ) : (
        <BoxOutline />
      )}
      {/* Above the photo, so the edge shows on a white one too. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] border border-photo-edge"
      />
      {children}
    </span>
  );
}

// The only drawn illustration in the apps (DESIGN.md "Shapes"); never a pattern.
function BoxOutline() {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="size-2/5 fill-none stroke-current stroke-[1.5] [stroke-linejoin:round]"
    >
      <path d="M50 18 82 34 50 50 18 34Z" />
      <path d="M18 34v34l32 16V50" />
      <path d="M82 34v34L50 84" />
    </svg>
  );
}

export { PhotoTile };
