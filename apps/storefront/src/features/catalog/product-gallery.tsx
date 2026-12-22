import type { ProductPhoto } from "@solid-tech/api-client";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { useState } from "react";

/**
 * Product photo gallery (DESIGN.md "Storefront > Product page" and "Photo tiles").
 * Starts on the product's thumbnail photo when set, otherwise the oldest photo; shows the box
 * outline on shelf when the product has no photos yet.
 */
export function ProductGallery({
  productName,
  photos,
  thumbnailPhotoId,
}: {
  productName: string;
  photos: ProductPhoto[];
  thumbnailPhotoId?: number | null;
}) {
  const [selectedPhotoId, setSelectedPhotoId] = useState<number | null>(() =>
    resolveInitialPhotoId(photos, thumbnailPhotoId),
  );

  const activePhoto =
    photos.find((photo) => photo.id === selectedPhotoId) ??
    photos.find((photo) => photo.id === thumbnailPhotoId) ??
    photos[0] ??
    null;

  return (
    <div className="flex flex-col gap-3">
      <PhotoTile
        src={activePhoto?.url ?? null}
        alt={activePhoto ? productName : ""}
        className="w-full"
      />

      {photos.length > 1 ? (
        <div
          role="list"
          aria-label="Product photos"
          className="-m-1 flex gap-2 overflow-x-auto p-1"
        >
          {photos.map((photo, index) => {
            const isSelected = activePhoto?.id === photo.id;
            return (
              <button
                key={photo.id}
                type="button"
                role="listitem"
                aria-label={`Photo ${index + 1} of ${photos.length}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedPhotoId(photo.id)}
                className={
                  isSelected
                    ? "relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-md border-2 border-primary bg-shelf transition-control active:scale-96"
                    : "relative size-16 shrink-0 cursor-pointer overflow-hidden rounded-md border border-line bg-shelf transition-control hover:border-line-strong active:scale-96"
                }
              >
                <img
                  src={photo.smallUrl}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="size-full object-cover"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-md border border-photo-edge"
                />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

function resolveInitialPhotoId(
  photos: ProductPhoto[],
  thumbnailPhotoId?: number | null,
): number | null {
  if (photos.length === 0) return null;
  if (thumbnailPhotoId != null && photos.some((photo) => photo.id === thumbnailPhotoId)) {
    return thumbnailPhotoId;
  }
  return photos[0]?.id ?? null;
}
