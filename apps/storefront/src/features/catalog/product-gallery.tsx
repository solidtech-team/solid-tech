import type { ProductPhoto } from "@solid-tech/api-client";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

/**
 * Product photo carousel (DESIGN.md "Components > Photo carousel" and
 * docs/design/storefront-pos-redesign.md "Product /p/$productSlug").
 *
 * - 0 photos: box outline on shelf.
 * - 1 photo: single square photo with no strip, arrows or dots.
 * - 2+ photos: CSS scroll-snap carousel; thumbnails on the left from lg (1024px),
 *   under the photo from md (768px), swipe + dots and arrows below md.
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
  const initialIndex = resolveInitialPhotoIndex(photos, thumbnailPhotoId);
  const [activeIndex, setActiveIndex] = useState<number>(initialIndex);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const programmaticTargetRef = useRef<number | null>(null);
  const programmaticResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasMountedRef = useRef(false);

  const safeIndex = photos.length > 0 ? Math.min(activeIndex, photos.length - 1) : 0;
  const hasMultiple = photos.length > 1;

  // Position the scroll-snap track on the initial photo (e.g. thumbnailPhotoId) without animation.
  useEffect(() => {
    const track = trackRef.current;
    if (!track || photos.length <= 1 || initialIndex === 0) return;
    if (track.clientWidth > 0) {
      track.scrollTo?.({ left: initialIndex * track.clientWidth, behavior: "instant" });
    }
  }, [initialIndex, photos.length]);

  // Keep the active thumbnail scrolled into view when more thumbnails exist than fit.
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    const activeThumb = thumbRefs.current[safeIndex];
    activeThumb?.scrollIntoView?.({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    });
  }, [safeIndex]);

  useEffect(() => {
    return () => {
      if (programmaticResetRef.current) clearTimeout(programmaticResetRef.current);
    };
  }, []);

  function goToIndex(nextIndex: number, behavior: ScrollBehavior) {
    if (photos.length <= 1) return;
    const clamped = Math.max(0, Math.min(photos.length - 1, nextIndex));
    setActiveIndex(clamped);

    const track = trackRef.current;
    if (track && track.clientWidth > 0) {
      const targetLeft = clamped * track.clientWidth;
      programmaticTargetRef.current = clamped;
      if (programmaticResetRef.current) clearTimeout(programmaticResetRef.current);
      programmaticResetRef.current = setTimeout(() => {
        programmaticTargetRef.current = null;
      }, 350);

      track.scrollTo?.({
        left: targetLeft,
        behavior: prefersReducedMotion() ? "instant" : behavior,
      });
    }
  }

  function handleTrackScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth <= 0) return;
    const nextIndex = Math.round(track.scrollLeft / track.clientWidth);
    const clamped = Math.max(0, Math.min(photos.length - 1, nextIndex));

    if (programmaticTargetRef.current !== null) {
      if (clamped === programmaticTargetRef.current) {
        programmaticTargetRef.current = null;
        if (programmaticResetRef.current) clearTimeout(programmaticResetRef.current);
      }
      return;
    }

    if (clamped !== safeIndex) {
      setActiveIndex(clamped);
    }
  }

  function handleCarouselKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!hasMultiple) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goToIndex(safeIndex - 1, "instant");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goToIndex(safeIndex + 1, "instant");
    }
  }

  // 0 photos: box outline on shelf.
  if (photos.length === 0) {
    return (
      <div className="min-w-0 lg:shrink lg:grow-0">
        <PhotoTile src={null} alt="" className="product-gallery-stage rounded-none md:rounded-md" />
      </div>
    );
  }

  // 1 photo: single square photo with no strip, no arrows and no dots.
  if (!hasMultiple) {
    const onlyPhoto = photos[0];
    return (
      <div className="min-w-0 lg:shrink lg:grow-0">
        <div
          data-slot="photo-tile"
          className="product-gallery-stage relative aspect-square overflow-hidden bg-shelf md:rounded-md"
        >
          <img
            src={onlyPhoto.url}
            alt={productName}
            loading="eager"
            decoding="async"
            draggable={false}
            className="size-full object-cover"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 border border-photo-edge md:rounded-md"
          />
        </div>
      </div>
    );
  }

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === photos.length - 1;

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={`${productName} photos`}
      className="flex min-w-0 flex-col gap-3 lg:shrink lg:grow-0 lg:flex-row lg:items-start"
    >
      {/* Thumbnail strip: left of the photo from lg (1024px), under the photo from md (768px). */}
      <div className="hidden md:order-2 md:block lg:relative lg:order-1 lg:w-20 lg:shrink-0 lg:self-stretch">
        <div
          role="list"
          aria-label="Product photos"
          className="no-scrollbar -m-1 flex flex-row gap-3 overflow-x-auto p-1 lg:absolute lg:-inset-1 lg:m-0 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto lg:p-1"
        >
          {photos.map((photo, index) => {
            const isSelected = index === safeIndex;
            return (
              <button
                key={photo.id}
                ref={(node) => {
                  thumbRefs.current[index] = node;
                }}
                type="button"
                role="listitem"
                aria-label={`Photo ${index + 1} of ${photos.length}`}
                aria-pressed={isSelected}
                onClick={() => goToIndex(index, "smooth")}
                className={
                  isSelected
                    ? "relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-md bg-shelf ring-2 ring-primary ring-offset-2 ring-offset-surface transition-control active:scale-96"
                    : "relative size-20 shrink-0 cursor-pointer overflow-hidden rounded-md bg-shelf transition-control hover:ring-1 hover:ring-line-strong active:scale-96"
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
      </div>

      {/* Main square stage: CSS scroll-snap track + overlay arrows (md+) + phone controls (< md). */}
      <div className="min-w-0 md:order-1 lg:order-2 lg:shrink lg:grow-0">
        <div className="product-gallery-stage relative">
          <div
            ref={trackRef}
            tabIndex={0}
            aria-label={`Photo ${safeIndex + 1} of ${photos.length}`}
            onKeyDown={handleCarouselKeyDown}
            onScroll={handleTrackScroll}
            data-slot="photo-carousel-track"
            className="no-scrollbar flex aspect-square w-full snap-x snap-mandatory overflow-x-auto bg-shelf focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring md:rounded-md"
          >
            {photos.map((photo, index) => (
              <div
                key={photo.id}
                data-slot="photo-tile"
                data-active={index === safeIndex ? "" : undefined}
                className="relative aspect-square w-full shrink-0 snap-start snap-always bg-shelf"
              >
                <img
                  src={photo.url}
                  alt={`${productName}, photo ${index + 1} of ${photos.length}`}
                  loading={index === initialIndex || index === 0 ? "eager" : "lazy"}
                  decoding="async"
                  draggable={false}
                  className="size-full object-cover"
                />
              </div>
            ))}
          </div>

          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 border border-photo-edge md:rounded-md"
          />

          {/* Overlay previous / next buttons from md (768px) up: 44px, 12px inside the edges. */}
          <button
            type="button"
            aria-label="Previous photo"
            disabled={isFirst}
            onClick={() => goToIndex(safeIndex - 1, "smooth")}
            className="absolute top-1/2 left-3 hidden size-tap-target -translate-y-1/2 cursor-pointer place-items-center rounded-md bg-surface-raised text-ink shadow-pop transition-control hover:bg-shelf active:not-disabled:scale-96 disabled:cursor-not-allowed disabled:opacity-40 md:inline-grid"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-5" />
          </button>

          <button
            type="button"
            aria-label="Next photo"
            disabled={isLast}
            onClick={() => goToIndex(safeIndex + 1, "smooth")}
            className="absolute top-1/2 right-3 hidden size-tap-target -translate-y-1/2 cursor-pointer place-items-center rounded-md bg-surface-raised text-ink shadow-pop transition-control hover:bg-shelf active:not-disabled:scale-96 disabled:cursor-not-allowed disabled:opacity-40 md:inline-grid"
          >
            <ChevronRightIcon aria-hidden="true" className="size-5" />
          </button>
        </div>

        {/* Phone controls (< 768px): previous, one dot per photo (active = 20px primary bar), next. */}
        <div className="flex items-center justify-between px-4 pt-2 md:hidden">
          <button
            type="button"
            aria-label="Previous photo"
            disabled={isFirst}
            onClick={() => goToIndex(safeIndex - 1, "smooth")}
            className="inline-grid size-tap-target cursor-pointer place-items-center rounded-md text-ink transition-control hover:bg-shelf active:not-disabled:scale-96 disabled:cursor-not-allowed disabled:text-ink-faint"
          >
            <ChevronLeftIcon aria-hidden="true" className="size-5" />
          </button>

          <div
            data-slot="carousel-dots"
            className="flex items-center gap-2"
            aria-label="Choose a photo"
          >
            {photos.map((photo, index) => {
              const isSelected = index === safeIndex;
              return (
                <button
                  key={photo.id}
                  type="button"
                  aria-label={`Go to photo ${index + 1} of ${photos.length}`}
                  aria-current={isSelected ? "true" : undefined}
                  onClick={() => goToIndex(index, "smooth")}
                  className="hit-area-44 inline-flex cursor-pointer items-center justify-center rounded-full"
                >
                  <span
                    aria-hidden="true"
                    className={
                      isSelected
                        ? "block h-1.5 w-5 rounded-full bg-primary transition-control"
                        : "block size-1.5 rounded-full bg-line-strong transition-control"
                    }
                  />
                </button>
              );
            })}
          </div>

          <button
            type="button"
            aria-label="Next photo"
            disabled={isLast}
            onClick={() => goToIndex(safeIndex + 1, "smooth")}
            className="inline-grid size-tap-target cursor-pointer place-items-center rounded-md text-ink transition-control hover:bg-shelf active:not-disabled:scale-96 disabled:cursor-not-allowed disabled:text-ink-faint"
          >
            <ChevronRightIcon aria-hidden="true" className="size-5" />
          </button>
        </div>

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {`Photo ${safeIndex + 1} of ${photos.length}`}
        </p>
      </div>
    </div>
  );
}

function resolveInitialPhotoIndex(
  photos: ProductPhoto[],
  thumbnailPhotoId?: number | null,
): number {
  if (photos.length === 0) return 0;
  if (thumbnailPhotoId != null) {
    const found = photos.findIndex((photo) => photo.id === thumbnailPhotoId);
    if (found >= 0) return found;
  }
  return 0;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}
