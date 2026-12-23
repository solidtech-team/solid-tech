import { Button } from "@solid-tech/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import { Chip } from "@solid-tech/ui/components/chip";
import { FieldDescription, FieldError } from "@solid-tech/ui/components/field";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import { Select } from "@solid-tech/ui/components/select";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CropIcon,
  ImagePlusIcon,
  Loader2Icon,
  StarIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import { PhotoCropDialog } from "@/features/catalog/photo-crop-dialog";
import { ACCEPTED_PHOTO_TYPES, MIN_SHARP_PHOTO_SIZE } from "@/features/catalog/photo-image";
import { SmallPhotoWarning } from "@/features/catalog/small-photo-warning";
import {
  MAX_PRODUCT_PHOTOS,
  type FormPhoto,
  type ProductPhotosState,
} from "@/features/catalog/use-product-photos";
import { cn } from "@/lib/utils";

const ARROW_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowDown: 1,
  ArrowLeft: -1,
  ArrowUp: -1,
};

/**
 * The Photos card of the product form (DESIGN.md "Product photos (admin)"): the open photo large,
 * what can be done with it in words, and every photo as a small tile. Its changes are saved with
 * the product.
 */
export function ProductPhotosCard({ photos }: { photos: ProductPhotosState }) {
  const card = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const {
    photos: formPhotos,
    thumbnailKey,
    openKey,
    preparingCount,
    problems,
    photoCount,
    linkOptions,
    followOption,
    followValues,
    targetsByKey,
    missingPhotoNote,
    isOpenLinked,
    canReorderPhotos,
    canMoveOpenLeft,
    canMoveOpenRight,
  } = photos;
  const isFull = photoCount >= MAX_PRODUCT_PHOTOS;
  const openIndex = formPhotos.findIndex((photo) => photo.key === openKey);
  const open = formPhotos[openIndex];
  const isOpenThumbnail = open !== undefined && open.key === thumbnailKey;
  const openTarget = open ? (targetsByKey[open.key] ?? []) : [];
  const linkedIndices = formPhotos
    .map((photo, index) => (photos.isPhotoLinked(photo) ? index : -1))
    .filter((index) => index !== -1);
  const openLinkedPos = linkedIndices.indexOf(openIndex);

  // Remove, Undo, "Use as thumbnail" and the arrow keys replace or move the control that was used,
  // so once the card has drawn again, focus goes to the control named here, or to Add photos.
  const focusNext = useRef<string>(undefined);
  useEffect(() => {
    if (focusNext.current === undefined) return;
    const find = (selector: string) => card.current?.querySelector<HTMLElement>(selector);
    (find(focusNext.current) ?? find('[data-photo="add"]'))?.focus();
    focusNext.current = undefined;
  });
  const openTile = '[role="radio"][aria-checked="true"]';

  const [adjustedPhoto, setAdjustedPhoto] = useState<FormPhoto>();
  const [isAdjusting, setIsAdjusting] = useState(false);
  const draggingKey = useRef<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  const pickFiles = () => fileInput.current?.click();

  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (draggingKey.current !== null || !event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setIsDropTarget(true);
    },
    onDragLeave: (event: DragEvent) => {
      // Moving over a tile inside the card also fires this; only leaving the card counts.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setIsDropTarget(false);
    },
    onDrop: (event: DragEvent) => {
      if (draggingKey.current !== null) return;
      event.preventDefault();
      setIsDropTarget(false);
      void photos.addFiles([...event.dataTransfer.files]);
    },
  };

  // The tiles are one group: the arrow keys move along it and open the photo they reach.
  const moveOpen = (event: KeyboardEvent) => {
    // Alt+Left is the browser's Back, and Ctrl or Cmd with an arrow belongs to the system.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const last = formPhotos.length - 1;
    const step = ARROW_STEPS[event.key];
    const next =
      step !== undefined
        ? (openIndex + step + formPhotos.length) % formPhotos.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? last
            : undefined;
    const photo = next === undefined ? undefined : formPhotos[next];
    if (!photo) return;
    event.preventDefault();
    photos.openPhoto(photo);
    focusNext.current = openTile;
  };

  return (
    <Card ref={card} {...dropHandlers} className={cn(isDropTarget && "outline-2 outline-primary")}>
      <CardHeader>
        <CardTitle>Photos</CardTitle>
        {photoCount > 0 && (
          <CardAction className="type-body-sm text-ink-muted tabular-nums">
            {photoCount} of {MAX_PRODUCT_PHOTOS}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="@container flex flex-col gap-3">
        {linkOptions.length > 1 && followOption && (
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="product-photos-follow" className="type-body-sm shrink-0 text-ink-muted">
              Photos follow
            </label>
            <div className="min-w-0 max-w-60 flex-1">
              <Select
                id="product-photos-follow"
                value={followOption}
                onChange={(event) => photos.setFollowOption(event.target.value)}
              >
                {linkOptions.map((option) => (
                  <option key={option.name} value={option.name}>
                    {option.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
        )}
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPTED_PHOTO_TYPES.join(",")}
          aria-label="Photo files"
          tabIndex={-1}
          className="sr-only"
          onChange={(event) => {
            void photos.addFiles([...(event.target.files ?? [])]);
            // So picking the same file again still counts as a change.
            event.target.value = "";
          }}
        />

        {formPhotos.length + preparingCount === 0 ? (
          <div
            className={cn(
              "flex aspect-4/3 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-surface p-6 text-center transition-control",
              isDropTarget && "border-primary bg-primary-soft",
            )}
          >
            <PhotoTile className="size-14" />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-photo="add"
              onClick={pickFiles}
            >
              <UploadIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add photos
            </Button>
            <span className="hidden type-caption text-ink-muted md:block">
              or drop them here, up to {MAX_PRODUCT_PHOTOS}
            </span>
          </div>
        ) : (
          // From a card as wide as the page (768 to 1279): the large photo on the left at 320px.
          <div className="flex flex-col gap-3 @xl:flex-row @xl:items-start @xl:gap-4">
            {open ? (
              <div className="relative @xl:w-80 @xl:shrink-0">
                <PhotoTile src={open.src} alt={photoName(open, openIndex)} className="w-full" />
                {isOpenThumbnail && !open.isRemoved && (
                  <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-primary px-2 py-1 type-caption-strong text-on-primary">
                    Thumbnail
                  </span>
                )}
                {open.picked && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-photo="adjust"
                    className="absolute! right-2 bottom-2"
                    onClick={() => {
                      setAdjustedPhoto(open);
                      setIsAdjusting(true);
                    }}
                  >
                    <CropIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
                    Adjust
                  </Button>
                )}
                {open.isRemoved && (
                  <div className="absolute inset-0 flex animate-in flex-col items-center justify-center gap-2 rounded-md bg-surface-raised/90 p-4 text-center duration-150 fade-in">
                    <p className="type-body-sm text-pretty text-ink">Removed when you save</p>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      aria-label={`Undo removing photo ${openIndex + 1}`}
                      data-photo="undo"
                      onClick={() => {
                        focusNext.current = '[data-photo="remove"]';
                        photos.undoRemove(open);
                      }}
                    >
                      Undo
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              // Only new photos still being prepared: their tile spins below.
              <PhotoTile className="w-full @xl:w-80 @xl:shrink-0" />
            )}

            {/* Four 80px tiles wide beside the large photo, like the side column. */}
            <div className="flex min-w-0 flex-1 flex-col gap-3 @xl:max-w-86">
              {open && !open.isRemoved && (
                <div className="flex min-h-control-sm items-center justify-between gap-2">
                  {isOpenThumbnail ? (
                    <p className="type-body-sm text-ink-muted">This one is shown in lists</p>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        focusNext.current = openTile;
                        photos.makeThumbnail(open);
                      }}
                    >
                      <StarIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
                      Use as thumbnail
                    </Button>
                  )}
                  <div className="flex shrink-0 items-center gap-2">
                    {canReorderPhotos && isOpenLinked && (
                      <>
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-sm"
                          aria-label="Move photo left"
                          data-photo="move-left"
                          disabled={!canMoveOpenLeft}
                          onClick={() => {
                            if (openLinkedPos === 1)
                              focusNext.current = '[data-photo="move-right"]';
                            photos.moveOpenPhoto(-1);
                          }}
                        >
                          <ArrowLeftIcon strokeWidth={2} aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="secondary"
                          size="icon-sm"
                          aria-label="Move photo right"
                          data-photo="move-right"
                          disabled={!canMoveOpenRight}
                          onClick={() => {
                            if (openLinkedPos === linkedIndices.length - 2) {
                              focusNext.current = '[data-photo="move-left"]';
                            }
                            photos.moveOpenPhoto(1);
                          }}
                        >
                          <ArrowRightIcon strokeWidth={2} aria-hidden="true" />
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      variant="secondary"
                      size="icon-sm"
                      aria-label={`Remove photo ${openIndex + 1}`}
                      data-photo="remove"
                      className="text-danger"
                      onClick={() => {
                        focusNext.current =
                          open.savedId === undefined ? openTile : '[data-photo="undo"]';
                        photos.removePhoto(open);
                      }}
                    >
                      <Trash2Icon strokeWidth={2} aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              )}

              {open && !open.isRemoved && followValues.length > 0 && (
                <div className="flex flex-col gap-2">
                  <p className="type-caption text-ink-muted">This photo shows for</p>
                  <div
                    role="group"
                    aria-label="This photo shows for"
                    className="flex flex-wrap gap-2"
                  >
                    <Chip
                      pressed={openTarget === "all"}
                      onPressedChange={() => photos.selectAllForPhoto(open)}
                    >
                      All
                    </Chip>
                    {followValues.map((value) => {
                      const selected =
                        Array.isArray(openTarget) &&
                        openTarget.some(
                          (picked) => picked.trim().toLowerCase() === value.trim().toLowerCase(),
                        );
                      return (
                        <Chip
                          key={value}
                          pressed={selected}
                          onPressedChange={() => photos.toggleValueForPhoto(open, value)}
                          className="h-auto! min-h-control-sm max-w-full shrink py-1 text-left whitespace-normal"
                        >
                          {value}
                        </Chip>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-2">
                <div
                  role="radiogroup"
                  aria-label="Photos"
                  className="contents"
                  onKeyDown={moveOpen}
                >
                  {formPhotos.map((photo, index) => {
                    const isOpen = photo.key === openKey;
                    const isThumbnail = photo.key === thumbnailKey;
                    const isLinked = photos.isPhotoLinked(photo);
                    const isDragTarget = dragOverKey === photo.key;
                    return (
                      <button
                        key={photo.key}
                        type="button"
                        role="radio"
                        aria-checked={isOpen}
                        aria-label={photoName(photo, index, isThumbnail)}
                        tabIndex={isOpen ? 0 : -1}
                        draggable={canReorderPhotos && isLinked}
                        className="relative cursor-pointer rounded-sm"
                        onClick={() => photos.openPhoto(photo)}
                        onDragStart={(event) => {
                          if (!isLinked) return;
                          draggingKey.current = photo.key;
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", photo.key);
                        }}
                        onDragOver={(event) => {
                          if (
                            !isLinked ||
                            !draggingKey.current ||
                            draggingKey.current === photo.key
                          ) {
                            return;
                          }
                          event.preventDefault();
                          event.stopPropagation();
                          event.dataTransfer.dropEffect = "move";
                          setDragOverKey(photo.key);
                        }}
                        onDragLeave={() => {
                          if (dragOverKey === photo.key) setDragOverKey(null);
                        }}
                        onDrop={(event) => {
                          if (!isLinked || !draggingKey.current) return;
                          event.preventDefault();
                          event.stopPropagation();
                          const fromIndex = formPhotos.findIndex(
                            (candidate) => candidate.key === draggingKey.current,
                          );
                          draggingKey.current = null;
                          setDragOverKey(null);
                          if (fromIndex !== -1 && fromIndex !== index) {
                            photos.movePhoto(fromIndex, index);
                          }
                        }}
                        onDragEnd={() => {
                          draggingKey.current = null;
                          setDragOverKey(null);
                        }}
                      >
                        <PhotoTile
                          src={photo.src}
                          className={cn(
                            "w-full rounded-sm transition-opacity duration-150",
                            isOpen && "ring-2 ring-primary",
                            isDragTarget &&
                              "ring-2 ring-primary ring-offset-2 ring-offset-surface-raised",
                            photo.isRemoved && "opacity-40",
                          )}
                        />
                        {isThumbnail && (
                          <span className="pointer-events-none absolute bottom-1 left-1 grid size-5 place-items-center rounded-sm bg-primary text-on-primary">
                            <StarIcon className="size-3 fill-current" aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                {Array.from({ length: preparingCount }, (_, index) => (
                  <span
                    key={`preparing-${index}`}
                    className="grid aspect-square place-items-center rounded-sm bg-shelf text-ink-muted"
                  >
                    <Loader2Icon className="size-5 animate-spin" aria-hidden="true" />
                    <span className="sr-only">Preparing photo</span>
                  </span>
                ))}
                {!isFull && (
                  <button
                    type="button"
                    aria-label="Add photos"
                    data-photo="add"
                    onClick={pickFiles}
                    className={cn(
                      "flex aspect-square cursor-pointer items-center justify-center rounded-sm border border-dashed border-line-strong bg-surface-raised text-primary transition-control hover:bg-primary-soft active:scale-96",
                      isDropTarget && "border-primary bg-primary-soft",
                    )}
                  >
                    <ImagePlusIcon className="size-5" strokeWidth={2} aria-hidden="true" />
                  </button>
                )}
              </div>
              {missingPhotoNote && (
                <p className="type-caption text-ink-muted">{missingPhotoNote}</p>
              )}
            </div>
          </div>
        )}

        {formPhotos.map(
          ({ key, picked }) =>
            picked &&
            picked.crop.width < MIN_SHARP_PHOTO_SIZE && (
              <SmallPhotoWarning key={key} fileName={picked.file.name} />
            ),
        )}
        <FieldError errors={problems.map((message) => ({ message }))} />
        <FieldDescription>
          {formPhotos.length + preparingCount === 0 ? (
            "The first photo becomes the thumbnail, the one shown in lists. You can pick another one later."
          ) : (
            <>
              <span className="hidden md:inline">Drop photos anywhere on this card. </span>
              Photos are cropped to a square.
            </>
          )}
        </FieldDescription>
      </CardContent>
      <PhotoCropDialog
        photo={adjustedPhoto?.picked}
        open={isAdjusting}
        onOpenChange={setIsAdjusting}
        onApply={async (crop, cropArea) => {
          if (adjustedPhoto) await photos.adjustPhoto(adjustedPhoto, crop, cropArea);
        }}
        returnFocusTo={() =>
          card.current?.querySelector<HTMLElement>('[data-photo="adjust"]') ?? null
        }
      />
    </Card>
  );
}

function photoName(photo: FormPhoto, index: number, isThumbnail = false): string {
  return [
    `Photo ${index + 1}`,
    isThumbnail && "thumbnail",
    photo.savedId === undefined && "not saved yet",
    photo.isRemoved && "removed when you save",
  ]
    .filter(Boolean)
    .join(", ");
}
