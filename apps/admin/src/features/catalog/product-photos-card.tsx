import { Button } from "@solid-tech/ui/components/button";
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@solid-tech/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@solid-tech/ui/components/dropdown-menu";
import { FieldDescription, FieldError } from "@solid-tech/ui/components/field";
import { PhotoTile } from "@solid-tech/ui/components/photo-tile";
import {
  CropIcon,
  EllipsisIcon,
  ImagePlusIcon,
  Loader2Icon,
  StarIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { PhotoCropDialog } from "@/features/catalog/photo-crop-dialog";
import { ACCEPTED_PHOTO_TYPES, MIN_SHARP_PHOTO_SIZE } from "@/features/catalog/photo-image";
import { SmallPhotoWarning } from "@/features/catalog/small-photo-warning";
import {
  MAX_PRODUCT_PHOTOS,
  type FormPhoto,
  type ProductPhotosState,
} from "@/features/catalog/use-product-photos";
import { cn } from "@/lib/utils";

/** The Photos card of the product form. Its changes are saved with the product. */
export function ProductPhotosCard({ photos }: { photos: ProductPhotosState }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [isDropTarget, setIsDropTarget] = useState(false);
  const { photos: formPhotos, thumbnailKey, preparingCount, problems, photoCount } = photos;
  const isFull = photoCount >= MAX_PRODUCT_PHOTOS;

  // Remove and Undo replace the button that was just used, so focus goes to the one in its place,
  // or to "Add photos" when the photo is gone.
  const grid = useRef<HTMLUListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const photoButton = (key?: string) =>
    grid.current?.querySelector<HTMLElement>(`[data-photo-button="${key}"]`) ?? null;
  const changedPhotoKey = useRef<string>(undefined);
  useEffect(() => {
    if (changedPhotoKey.current === undefined) return;
    (photoButton(changedPhotoKey.current) ?? addButton.current)?.focus();
    changedPhotoKey.current = undefined;
  });

  const [adjustedPhoto, setAdjustedPhoto] = useState<FormPhoto>();
  const [isAdjusting, setIsAdjusting] = useState(false);

  const pickFiles = () => fileInput.current?.click();

  const dropHandlers = {
    onDragOver: (event: DragEvent) => {
      if (!event.dataTransfer.types.includes("Files")) return;
      event.preventDefault();
      setIsDropTarget(true);
    },
    onDragLeave: (event: DragEvent) => {
      // Moving over a tile inside the card also fires this; only leaving the card counts.
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      setIsDropTarget(false);
    },
    onDrop: (event: DragEvent) => {
      event.preventDefault();
      setIsDropTarget(false);
      void photos.addFiles([...event.dataTransfer.files]);
    },
  };

  return (
    <Card {...dropHandlers}>
      <CardHeader>
        <CardTitle>Photos</CardTitle>
        {photoCount > 0 && (
          <CardAction className="type-body-sm text-ink-muted tabular-nums">
            {photoCount} of {MAX_PRODUCT_PHOTOS}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="@container flex flex-col gap-3">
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
              "flex min-h-40 flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong bg-surface p-6 text-center transition-control",
              isDropTarget && "border-primary bg-primary-soft",
            )}
          >
            <PhotoTile className="size-14" />
            <Button ref={addButton} type="button" variant="secondary" size="sm" onClick={pickFiles}>
              <UploadIcon strokeWidth={2} aria-hidden="true" data-icon="inline-start" />
              Add photos
            </Button>
            <span className="hidden type-caption text-ink-muted md:block">or drop them here</span>
          </div>
        ) : (
          <ul
            ref={grid}
            className="grid grid-cols-2 gap-4 @sm:grid-cols-3 @lg:grid-cols-4 @2xl:grid-cols-5"
          >
            {formPhotos.map((photo, index) => (
              <PhotoItem
                key={photo.key}
                photo={photo}
                position={index + 1}
                isThumbnail={photo.key === thumbnailKey}
                onAdjust={() => {
                  setAdjustedPhoto(photo);
                  setIsAdjusting(true);
                }}
                onMakeThumbnail={() => photos.makeThumbnail(photo)}
                onRemove={() => {
                  changedPhotoKey.current = photo.key;
                  photos.removePhoto(photo);
                }}
                onUndoRemove={() => {
                  changedPhotoKey.current = photo.key;
                  photos.undoRemove(photo);
                }}
              />
            ))}
            {Array.from({ length: preparingCount }, (_, index) => (
              <li
                key={`preparing-${index}`}
                className="grid aspect-square place-items-center rounded-md bg-shelf text-ink-muted"
              >
                <Loader2Icon className="size-6 animate-spin" aria-hidden="true" />
                <span className="sr-only">Preparing photo</span>
              </li>
            ))}
            {!isFull && (
              <li>
                <button
                  ref={addButton}
                  type="button"
                  onClick={pickFiles}
                  className={cn(
                    "flex aspect-square w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-line-strong bg-surface-raised p-2 type-label text-primary transition-control hover:bg-primary-soft active:scale-96",
                    isDropTarget && "border-primary bg-primary-soft",
                  )}
                >
                  <ImagePlusIcon className="size-5" strokeWidth={2} aria-hidden="true" />
                  Add photos
                </button>
              </li>
            )}
          </ul>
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
          Photos are cropped to a square. The thumbnail is the one shown in lists.
        </FieldDescription>
      </CardContent>
      <PhotoCropDialog
        photo={adjustedPhoto?.picked}
        open={isAdjusting}
        onOpenChange={setIsAdjusting}
        onApply={async (crop, cropArea) => {
          if (adjustedPhoto) await photos.adjustPhoto(adjustedPhoto, crop, cropArea);
        }}
        returnFocusTo={() => photoButton(adjustedPhoto?.key)}
      />
    </Card>
  );
}

function PhotoItem({
  photo,
  position,
  isThumbnail,
  onAdjust,
  onMakeThumbnail,
  onRemove,
  onUndoRemove,
}: {
  photo: FormPhoto;
  position: number;
  isThumbnail: boolean;
  onAdjust: () => void;
  onMakeThumbnail: () => void;
  onRemove: () => void;
  onUndoRemove: () => void;
}) {
  const alt = `Photo ${position}${photo.savedId === undefined ? ", not saved yet" : ""}`;

  if (photo.isRemoved) {
    return (
      <li className="relative">
        <PhotoTile src={photo.src} alt={alt} className="w-full" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-md border border-line bg-surface-raised/90 p-2 text-center">
          <p className="type-caption text-pretty text-ink">Removed when you save</p>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-label={`Undo removing photo ${position}`}
            data-photo-button={photo.key}
            onClick={onUndoRemove}
          >
            Undo
          </Button>
        </div>
      </li>
    );
  }

  return (
    <li className="relative">
      <PhotoTile
        src={photo.src}
        alt={alt}
        className={cn("w-full", isThumbnail && "outline-2 outline-primary")}
      />
      {isThumbnail && (
        <span className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-primary px-2 py-1 type-caption-strong text-on-primary">
          Thumbnail
        </span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type="button"
              variant="secondary"
              size="icon-sm"
              aria-label={`Options for photo ${position}`}
              data-photo-button={photo.key}
              className="absolute! top-2 right-2"
            />
          }
        >
          <EllipsisIcon strokeWidth={2} aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {photo.picked && (
            <DropdownMenuItem onClick={onAdjust}>
              <CropIcon strokeWidth={2} aria-hidden="true" />
              Adjust
            </DropdownMenuItem>
          )}
          {!isThumbnail && (
            <DropdownMenuItem onClick={onMakeThumbnail}>
              <StarIcon strokeWidth={2} aria-hidden="true" />
              Make thumbnail
            </DropdownMenuItem>
          )}
          <DropdownMenuItem variant="danger" onClick={onRemove}>
            <Trash2Icon strokeWidth={2} aria-hidden="true" />
            Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}
